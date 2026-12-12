-- 076 — Contrat de traitement des données accepté à l'inscription
--
-- 1. Le superutilisateur publie le contrat validé (PDF). Une version publiée ne
--    se modifie ni ne se supprime ; la plus récente est en vigueur.
-- 2. Sans contrat publié, les inscriptions restent fermées.
-- 3. Une entreprise n'est créée qu'avec l'acceptation de la version en vigueur :
--    qui, quand, et l'empreinte exacte du fichier accepté.
--
-- Le fichier vit dans la base : il suit donc ses sauvegardes automatiques, que
-- le stockage n'a pas. Aucune ligne existante n'est modifiée.
-- À appliquer AVANT le code ; l'ancien code ne peut plus inscrire (il ne
-- transmet pas d'acceptation), ce qui est voulu.
begin;
set local lock_timeout = '5s';

create table if not exists securionis_prive.contrats (
  version integer primary key check (version > 0),
  fichier bytea not null check (octet_length(fichier) between 100 and 3145728 and substr(fichier, 1, 5) = '%PDF-'::bytea),
  empreinte text not null unique generated always as (encode(sha256(fichier), 'hex')) stored,
  publie_le timestamptz not null default now(),
  publie_par uuid not null
);
create table if not exists securionis_prive.contrats_acceptations (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  version integer not null references securionis_prive.contrats(version),
  utilisateur_id uuid not null,
  nom text not null,
  email text not null,
  acceptee_le timestamptz not null default now(),
  primary key (entreprise_id, version)
);
alter table securionis_prive.contrats enable row level security;
alter table securionis_prive.contrats_acceptations enable row level security;
revoke all on securionis_prive.contrats, securionis_prive.contrats_acceptations from public, anon, authenticated, service_role;
-- Le registre garde la preuve du contrat après la destruction, sans nom de personne.
alter table securionis_prive.departs_entreprises
  add column if not exists contrat_version integer,
  add column if not exists contrat_accepte_le timestamptz;

create or replace function securionis_prive.contrat_immuable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Seule la destruction confirmée d'une entreprise (075) emporte son acceptation.
  if tg_table_name = 'contrats_acceptations' and tg_op = 'DELETE' and securionis_prive.en_destruction() then
    update securionis_prive.departs_entreprises set contrat_version = old.version, contrat_accepte_le = old.acceptee_le
    where entreprise_id = old.entreprise_id and old.version > coalesce(contrat_version, 0);
    return old;
  end if;
  raise exception 'Contrats et acceptations sont conservés tels quels' using errcode = '42501';
end $$;
drop trigger if exists contrat_immuable on securionis_prive.contrats;
create trigger contrat_immuable before update or delete on securionis_prive.contrats
  for each row execute function securionis_prive.contrat_immuable();
drop trigger if exists contrat_immuable on securionis_prive.contrats_acceptations;
create trigger contrat_immuable before update or delete on securionis_prive.contrats_acceptations
  for each row execute function securionis_prive.contrat_immuable();

create or replace function securionis_prive.contrat_en_vigueur() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', version, 'empreinte', empreinte, 'publie_le', publie_le)
  from securionis_prive.contrats order by version desc limit 1
$$;

-- Lu par son empreinte : la personne accepte exactement le fichier affiché,
-- même si une autre version paraît entre-temps.
create or replace function public.lire_contrat(p_empreinte text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', version, 'fichier', translate(encode(fichier, 'base64'), E'\n', ''))
  from securionis_prive.contrats where empreinte = p_empreinte
$$;

create or replace function public.mon_contrat() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', c.version, 'empreinte', c.empreinte, 'acceptee_le', a.acceptee_le, 'nom', a.nom)
  from securionis_prive.contrats_acceptations a join securionis_prive.contrats c using (version)
  where a.entreprise_id = securionis_prive.administrateur_de() order by a.version desc limit 1
$$;

create or replace function public.plateforme_publier_contrat(p_fichier text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare contenu bytea; v integer; e text;
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  contenu := decode(p_fichier, 'base64');
  -- Même verrou que les inscriptions : aucune ne se termine pendant la publication.
  perform 1 from securionis_prive.plateforme_reglages for update;
  select version into v from securionis_prive.contrats where empreinte = encode(sha256(contenu), 'hex');
  if v is not null then
    if v = (select max(version) from securionis_prive.contrats) then return v; end if; -- rejeu
    raise exception 'CONTRAT_DEJA_PUBLIE' using errcode = '23505';
  end if;
  insert into securionis_prive.contrats(version, fichier, publie_par)
  values ((select coalesce(max(version), 0) + 1 from securionis_prive.contrats), contenu, auth.uid())
  returning version, empreinte into v, e;
  insert into public.audit_logs(user_id, action, resource, details)
  values (auth.uid(), 'plateforme_publier_contrat', 'plateforme', jsonb_build_object('version', v, 'empreinte', e));
  return v;
end $$;

-- Sans contrat publié, aucune place n'est ouverte, quel que soit le réglage.
create or replace function securionis_prive.places_ouvertes() returns boolean
language sql stable security definer set search_path = '' as $$
  select r.inscriptions_ouvertes
    and exists (select 1 from securionis_prive.contrats)
    and (select count(*) from public.entreprises where inscrite_le is not null) < r.max_entreprises
  from securionis_prive.plateforme_reglages r;
$$;

create or replace function public.plateforme_regler(p_acteur uuid, p_ouvertes boolean, p_max_entreprises integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform securionis_prive.exiger_superutilisateur(p_acteur);
  if p_ouvertes and not exists (select 1 from securionis_prive.contrats) then raise exception 'CONTRAT_ABSENT' using errcode = '23514'; end if;
  -- `where` obligatoire : Supabase refuse (safeupdate) toute mise à jour sans
  -- clause sur les appels de l'API, y compris dans une fonction.
  update securionis_prive.plateforme_reglages set inscriptions_ouvertes = p_ouvertes, max_entreprises = p_max_entreprises where unique_ligne;
  insert into public.audit_logs(user_id, action, resource, details)
  values (p_acteur, 'plateforme_regler', 'plateforme', jsonb_build_object('inscriptions_ouvertes', p_ouvertes, 'max_entreprises', p_max_entreprises));
end $$;

create or replace function public.lire_inscription_entreprise(p_jeton_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('entreprise', i.entreprise_nom, 'nom', i.nom, 'email', i.email,
    'ouverte', coalesce(securionis_prive.places_ouvertes(), false),
    'contrat', securionis_prive.contrat_en_vigueur(),
    'compte', securionis_prive.compte_inacheve(i.email))
  from securionis_prive.inscriptions_entreprises i
  where i.jeton_hash = p_jeton_hash and i.terminee_le is null and i.expire_le > now()
$$;

-- L'ancienne signature créait une entreprise sans acceptation : elle disparaît.
drop function if exists public.finaliser_inscription_entreprise(text, uuid);
create or replace function public.finaliser_inscription_entreprise(p_jeton_hash text, p_utilisateur uuid, p_contrat text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare i securionis_prive.inscriptions_entreprises%rowtype; r securionis_prive.plateforme_reglages%rowtype; societe uuid;
  contrat jsonb;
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
  contrat := securionis_prive.contrat_en_vigueur();
  if p_contrat is distinct from contrat->>'empreinte' then raise exception 'CONTRAT_DIFFERENT' using errcode = '22023'; end if;
  if p_utilisateur is null or p_utilisateur is distinct from securionis_prive.compte_inacheve(i.email) then
    raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023';
  end if;
  insert into public.entreprises(nom, email, inscrite_le, max_comptes, max_emails_jour, max_ia_mois)
  values (i.entreprise_nom, i.email, now(), r.max_comptes_depart, r.max_emails_depart, r.max_ia_depart) returning id into societe;
  update public.profiles set entreprise_id = societe, role = 'administrateur', nom = i.nom, updated_at = now() where id = p_utilisateur;
  if not found then raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023'; end if;
  insert into securionis_prive.contrats_acceptations(entreprise_id, version, utilisateur_id, nom, email)
  values (societe, (contrat->>'version')::integer, p_utilisateur, i.nom, i.email);
  perform securionis_prive.copier_referentiel(r.entreprise_modele, societe);
  update securionis_prive.inscriptions_entreprises set terminee_le = now(), entreprise_id = societe, utilisateur_id = p_utilisateur where id = i.id;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_utilisateur, 'register_entreprise', 'entreprises', societe,
    jsonb_build_object('nom', i.entreprise_nom, 'contrat_version', contrat->'version', 'contrat_empreinte', contrat->'empreinte'));
  return societe;
end $$;

create or replace function public.plateforme_etat() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  return jsonb_build_object(
    'inscriptions_ouvertes', (select inscriptions_ouvertes from securionis_prive.plateforme_reglages),
    'max_entreprises', (select max_entreprises from securionis_prive.plateforme_reglages),
    'contrat', securionis_prive.contrat_en_vigueur(),
    'entreprises', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'nom', e.nom, 'depuis', coalesce(e.inscrite_le, e.created_at), 'inscrite', e.inscrite_le is not null,
        'suspendue_le', e.suspendue_le, 'max_comptes', e.max_comptes, 'max_emails_jour', e.max_emails_jour, 'max_ia_mois', e.max_ia_mois,
        'ia_mois', coalesce((select l.compteur from public.rate_limits l where l.cle = 'ia-entreprise:' || e.id::text and l.fenetre_fin > now()), 0),
        'protegee', exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.entreprise_id = e.id),
        'documents_manquants', (select count(*) from securionis_prive.documents_manquants(e.id)),
        'contrat_version', (select max(a.version) from securionis_prive.contrats_acceptations a where a.entreprise_id = e.id),
        'comptes', (select count(*) from public.profiles p where p.entreprise_id = e.id and p.desactive_le is null)
      ) order by e.created_at, e.id), '[]'::jsonb) from public.entreprises e)
  );
end $$;

do $$ declare f text; begin
  foreach f in array array['securionis_prive.contrat_immuable()', 'securionis_prive.contrat_en_vigueur()', 'public.lire_contrat(text)', 'public.mon_contrat()',
    'public.plateforme_publier_contrat(text)', 'public.finaliser_inscription_entreprise(text,uuid,text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.mon_contrat(), public.plateforme_publier_contrat(text) to authenticated;
grant execute on function public.lire_contrat(text), public.finaliser_inscription_entreprise(text, uuid, text) to service_role;

commit;
