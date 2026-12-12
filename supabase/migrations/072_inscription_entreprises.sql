-- 072 : inscription libre des entreprises et administration de la plateforme.
--
-- Une entreprise s'inscrit seule, après avoir prouvé qu'elle reçoit les emails
-- de l'adresse indiquée. Aucun compte n'existe avant cette preuve et aucun mot
-- de passe n'est conservé en attente. Les inscriptions sont FERMÉES à la
-- livraison : seul le superutilisateur les ouvre.
--
-- Le superutilisateur n'est pas un rôle d'entreprise. Il ne reçoit aucun droit
-- sur les chantiers, visites ou fichiers d'une autre entreprise : il lit leur
-- nom, leur état et leur nombre de comptes, et rien d'autre.
--
-- Aucune ligne existante n'est modifiée ; les colonnes ajoutées restent nulles,
-- ce qui signifie « aucune limite, aucune suspension ».
begin;
set local lock_timeout = '5s';

alter table public.entreprises
  add column if not exists inscrite_le timestamptz,
  add column if not exists suspendue_le timestamptz,
  add column if not exists max_comptes integer check (max_comptes between 1 and 1000),
  add column if not exists max_emails_jour integer check (max_emails_jour between 1 and 10000);
comment on column public.entreprises.inscrite_le is 'Inscription par le formulaire public ; null = entreprise d''origine.';
comment on column public.entreprises.suspendue_le is 'Accès suspendu depuis cette date ; null = active.';
comment on column public.entreprises.max_comptes is 'Comptes actifs autorisés ; null = sans limite.';
comment on column public.entreprises.max_emails_jour is 'Destinataires d''emails par jour ; null = sans limite.';

-- Un administrateur modifie les coordonnées de son entreprise, jamais son état
-- ni ses limites. Les droits par colonne valent quelle que soit la RLS.
revoke insert, update, delete, truncate on public.entreprises from public, anon, authenticated;
grant update (nom, adresse, npa, ville, telephone, email, logo_url, updated_at) on public.entreprises to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Données de la plateforme : schéma privé, aucun accès direct.
-- ---------------------------------------------------------------------------
create table if not exists securionis_prive.plateforme_administrateurs (
  utilisateur_id uuid primary key references public.profiles(id),
  depuis timestamptz not null default now()
);
create table if not exists securionis_prive.plateforme_reglages (
  unique_ligne boolean primary key default true check (unique_ligne),
  inscriptions_ouvertes boolean not null default false,
  max_entreprises integer not null default 10 check (max_entreprises between 0 and 10000),
  max_comptes_depart integer not null default 10 check (max_comptes_depart between 1 and 1000),
  max_emails_depart integer not null default 20 check (max_emails_depart between 1 and 10000)
);
insert into securionis_prive.plateforme_reglages default values on conflict do nothing;
create table if not exists securionis_prive.inscriptions_entreprises (
  id uuid primary key default gen_random_uuid(),
  entreprise_nom text not null check (char_length(entreprise_nom) between 2 and 120),
  nom text not null check (char_length(nom) between 2 and 120),
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254),
  jeton_hash text not null unique check (jeton_hash ~ '^[0-9a-f]{64}$'),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '24 hours',
  terminee_le timestamptz,
  entreprise_id uuid references public.entreprises(id),
  utilisateur_id uuid references public.profiles(id)
);
create index if not exists inscriptions_entreprises_email on securionis_prive.inscriptions_entreprises(email);
alter table securionis_prive.plateforme_administrateurs enable row level security;
alter table securionis_prive.plateforme_reglages enable row level security;
alter table securionis_prive.inscriptions_entreprises enable row level security;
revoke all on securionis_prive.plateforme_administrateurs, securionis_prive.plateforme_reglages,
  securionis_prive.inscriptions_entreprises from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Suspension : même fermeture qu'un compte désactivé (071).
-- ---------------------------------------------------------------------------
create or replace function public.entreprise_suspendue() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.entreprises e on e.id = p.entreprise_id
    where p.id = auth.uid() and e.suspendue_le is not null
  );
$$;
revoke all on function public.entreprise_suspendue() from public, anon, authenticated;
grant execute on function public.entreprise_suspendue() to authenticated, service_role;

create or replace function public.session_mfa_valide() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists (
      select 1 from public.profiles p left join public.entreprises e on e.id = p.entreprise_id
      where p.id = auth.uid() and (p.desactive_le is not null or e.suspendue_le is not null)
    )
    and (
      coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'
      )
    );
$$;

create or replace function public.user_entreprise() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.entreprise_id from public.profiles p left join public.entreprises e on e.id = p.entreprise_id
  where p.id = auth.uid() and p.desactive_le is null and e.suspendue_le is null
$$;

create or replace function public.user_role() returns text
language sql stable security definer set search_path = public, pg_catalog as $$
  select p.role from public.profiles p left join public.entreprises e on e.id = p.entreprise_id
  where p.id = auth.uid() and p.desactive_le is null and e.suspendue_le is null
$$;

-- ---------------------------------------------------------------------------
-- 3. Limites de départ.
-- ---------------------------------------------------------------------------
create or replace function public.profil_limiter_comptes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare limite integer;
begin
  if new.entreprise_id is null or new.desactive_le is not null then return null; end if;
  if tg_op = 'UPDATE' and old.entreprise_id is not distinct from new.entreprise_id and old.desactive_le is null then return null; end if;
  select max_comptes into limite from public.entreprises where id = new.entreprise_id;
  if limite is null then return null; end if;
  perform securionis_prive.verrouiller_equipe(new.entreprise_id);
  if (select count(*) from public.profiles where entreprise_id = new.entreprise_id and desactive_le is null) > limite then
    raise exception 'LIMITE_COMPTES' using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function public.profil_limiter_comptes() from public, anon, authenticated;
drop trigger if exists profil_limiter_comptes on public.profiles;
create trigger profil_limiter_comptes
  after insert or update of entreprise_id, desactive_le on public.profiles
  for each row execute function public.profil_limiter_comptes();

-- Compte les destinataires, pas les messages, pour toute l'entreprise. Un envoi
-- refusé ne consomme rien.
create or replace function public.consommer_quota_emails(p_utilisateur uuid, p_nombre integer) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare societe uuid; limite integer; cle_quota text; ligne public.rate_limits%rowtype;
begin
  if p_nombre is null or p_nombre not between 1 and 1000 then raise exception 'Quota invalide' using errcode = '22023'; end if;
  select e.id, e.max_emails_jour into societe, limite
  from public.profiles p join public.entreprises e on e.id = p.entreprise_id
  where p.id = p_utilisateur and p.desactive_le is null and e.suspendue_le is null;
  if societe is null then return false; end if;
  if limite is null then return true; end if;
  cle_quota := 'emails-entreprise:' || societe::text;
  insert into public.rate_limits(cle, compteur, fenetre_fin) values (cle_quota, 0, clock_timestamp() + interval '1 day') on conflict (cle) do nothing;
  select * into ligne from public.rate_limits where cle = cle_quota for update;
  if ligne.fenetre_fin <= clock_timestamp() then
    ligne.compteur := 0; ligne.fenetre_fin := clock_timestamp() + interval '1 day';
  end if;
  if ligne.compteur + p_nombre > limite then return false; end if;
  update public.rate_limits set compteur = ligne.compteur + p_nombre, fenetre_fin = ligne.fenetre_fin where cle = cle_quota;
  return true;
end $$;
revoke all on function public.consommer_quota_emails(uuid, integer) from public, anon, authenticated;
grant execute on function public.consommer_quota_emails(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Inscription. Fonctions réservées au serveur.
-- ---------------------------------------------------------------------------
create or replace function public.refuser_inscription_publique() returns trigger
language plpgsql security definer set search_path = 'public', 'pg_catalog' as $$
declare marqueur text;
begin
  -- Relecture : GoTrue pose `app_metadata` après l'insertion (voir 053).
  select u.raw_app_meta_data->>'cree_par' into marqueur from auth.users u where u.id = new.id;
  if coalesce(marqueur, '') not in ('admin', 'inscription') then
    raise exception 'Inscription directe fermée : passez par l''application (migrations 053 et 072).'
      using errcode = 'insufficient_privilege';
  end if;
  return null;
end $$;
revoke all on function public.refuser_inscription_publique() from public, anon, authenticated;

create or replace function securionis_prive.places_ouvertes() returns boolean
language sql stable security definer set search_path = '' as $$
  select r.inscriptions_ouvertes
    and (select count(*) from public.entreprises where inscrite_le is not null) < r.max_entreprises
  from securionis_prive.plateforme_reglages r;
$$;
revoke all on function securionis_prive.places_ouvertes() from public, anon, authenticated, service_role;

create or replace function public.inscriptions_ouvertes() returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(securionis_prive.places_ouvertes(), false) $$;
revoke all on function public.inscriptions_ouvertes() from public, anon, authenticated;
grant execute on function public.inscriptions_ouvertes() to service_role;

-- Compte créé par une inscription interrompue avant son rattachement.
create or replace function securionis_prive.compte_inacheve(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = p_email and u.raw_app_meta_data->>'cree_par' = 'inscription' and p.entreprise_id is null
$$;
revoke all on function securionis_prive.compte_inacheve(text) from public, anon, authenticated, service_role;

create or replace function public.preparer_inscription_entreprise(p_entreprise text, p_nom text, p_email text, p_jeton_hash text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare adresse text := lower(btrim(p_email));
begin
  if not coalesce(securionis_prive.places_ouvertes(), false) then return 'fermee'; end if;
  delete from securionis_prive.inscriptions_entreprises where terminee_le is null and expire_le < now() - interval '7 days';
  if exists (select 1 from auth.users where lower(email) = adresse) and securionis_prive.compte_inacheve(adresse) is null then
    return 'compte_existant';
  end if;
  -- Une nouvelle demande remplace la précédente : un seul lien reste valable.
  delete from securionis_prive.inscriptions_entreprises where email = adresse and terminee_le is null;
  insert into securionis_prive.inscriptions_entreprises(entreprise_nom, nom, email, jeton_hash)
  values (btrim(p_entreprise), btrim(p_nom), adresse, p_jeton_hash);
  return 'creee';
end $$;

create or replace function public.lire_inscription_entreprise(p_jeton_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('entreprise', i.entreprise_nom, 'nom', i.nom, 'email', i.email,
    'ouverte', coalesce(securionis_prive.places_ouvertes(), false),
    'compte', securionis_prive.compte_inacheve(i.email))
  from securionis_prive.inscriptions_entreprises i
  where i.jeton_hash = p_jeton_hash and i.terminee_le is null and i.expire_le > now()
$$;

create or replace function public.finaliser_inscription_entreprise(p_jeton_hash text, p_utilisateur uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare i securionis_prive.inscriptions_entreprises%rowtype; r securionis_prive.plateforme_reglages%rowtype; societe uuid;
begin
  -- Le verrou des réglages sérialise les inscriptions : le plafond est exact.
  select * into r from securionis_prive.plateforme_reglages for update;
  select * into i from securionis_prive.inscriptions_entreprises where jeton_hash = p_jeton_hash for update;
  if i.id is null then raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023'; end if;
  if i.terminee_le is not null then
    if i.utilisateur_id = p_utilisateur then return i.entreprise_id; end if;
    raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023';
  end if;
  if i.expire_le <= now() then raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023'; end if;
  if not coalesce(securionis_prive.places_ouvertes(), false) then raise exception 'INSCRIPTIONS_FERMEES' using errcode = '22023'; end if;
  if p_utilisateur is null or p_utilisateur is distinct from securionis_prive.compte_inacheve(i.email) then
    raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023';
  end if;
  insert into public.entreprises(nom, email, inscrite_le, max_comptes, max_emails_jour)
  values (i.entreprise_nom, i.email, now(), r.max_comptes_depart, r.max_emails_depart) returning id into societe;
  update public.profiles set entreprise_id = societe, role = 'administrateur', nom = i.nom, updated_at = now() where id = p_utilisateur;
  if not found then raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023'; end if;
  update securionis_prive.inscriptions_entreprises set terminee_le = now(), entreprise_id = societe, utilisateur_id = p_utilisateur where id = i.id;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_utilisateur, 'register_entreprise', 'entreprises', societe, jsonb_build_object('nom', i.entreprise_nom));
  return societe;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Superutilisateur. Second facteur obligatoire.
-- ---------------------------------------------------------------------------
create or replace function public.est_superutilisateur() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2' and public.session_mfa_valide()
    and exists (select 1 from securionis_prive.plateforme_administrateurs where utilisateur_id = auth.uid());
$$;
revoke all on function public.est_superutilisateur() from public, anon, authenticated;
grant execute on function public.est_superutilisateur() to authenticated, service_role;

create or replace function public.plateforme_etat() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  return jsonb_build_object(
    'inscriptions_ouvertes', (select inscriptions_ouvertes from securionis_prive.plateforme_reglages),
    'max_entreprises', (select max_entreprises from securionis_prive.plateforme_reglages),
    'entreprises', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'nom', e.nom, 'depuis', coalesce(e.inscrite_le, e.created_at), 'inscrite', e.inscrite_le is not null,
        'suspendue_le', e.suspendue_le, 'max_comptes', e.max_comptes, 'max_emails_jour', e.max_emails_jour,
        'protegee', exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.entreprise_id = e.id),
        'comptes', (select count(*) from public.profiles p where p.entreprise_id = e.id and p.desactive_le is null)
      ) order by e.created_at, e.id), '[]'::jsonb) from public.entreprises e)
  );
end $$;
revoke all on function public.plateforme_etat() from public, anon, authenticated;
grant execute on function public.plateforme_etat() to authenticated;

-- Appelées par le serveur après `est_superutilisateur()` sur la session réelle ;
-- l'auteur est revérifié ici.
create or replace function securionis_prive.exiger_superutilisateur(p_acteur uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id
    where a.utilisateur_id = p_acteur and p.desactive_le is null) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
end $$;
revoke all on function securionis_prive.exiger_superutilisateur(uuid) from public, anon, authenticated, service_role;

create or replace function public.plateforme_regler(p_acteur uuid, p_ouvertes boolean, p_max_entreprises integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform securionis_prive.exiger_superutilisateur(p_acteur);
  -- `where` obligatoire : Supabase refuse (safeupdate) toute mise à jour sans
  -- clause sur les appels de l'API, y compris dans une fonction.
  update securionis_prive.plateforme_reglages set inscriptions_ouvertes = p_ouvertes, max_entreprises = p_max_entreprises where unique_ligne;
  insert into public.audit_logs(user_id, action, resource, details)
  values (p_acteur, 'plateforme_regler', 'plateforme', jsonb_build_object('inscriptions_ouvertes', p_ouvertes, 'max_entreprises', p_max_entreprises));
end $$;

create or replace function public.plateforme_modifier_entreprise(p_acteur uuid, p_entreprise uuid, p_suspendue boolean, p_max_comptes integer, p_max_emails integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform securionis_prive.exiger_superutilisateur(p_acteur);
  -- L'entreprise du superutilisateur ne peut être ni suspendue ni limitée.
  if exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.entreprise_id = p_entreprise) then
    raise exception 'ENTREPRISE_PROTEGEE' using errcode = '23514';
  end if;
  update public.entreprises set max_comptes = p_max_comptes, max_emails_jour = p_max_emails,
    suspendue_le = case when p_suspendue then coalesce(suspendue_le, now()) end
  where id = p_entreprise;
  if not found then raise exception 'ENTREPRISE_INTROUVABLE' using errcode = 'P0002'; end if;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_acteur, 'plateforme_modifier_entreprise', 'entreprises', p_entreprise,
    jsonb_build_object('suspendue', p_suspendue, 'max_comptes', p_max_comptes, 'max_emails_jour', p_max_emails));
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'public.preparer_inscription_entreprise(text,text,text,text)',
    'public.lire_inscription_entreprise(text)',
    'public.finaliser_inscription_entreprise(text,uuid)',
    'public.plateforme_regler(uuid,boolean,integer)',
    'public.plateforme_modifier_entreprise(uuid,uuid,boolean,integer,integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

commit;
