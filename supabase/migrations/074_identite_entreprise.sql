-- 074 — Ce qui appartient à chaque entreprise
--
-- 1. Plafond mensuel des demandes à l'IA, par entreprise (null = sans limite).
-- 2. Facturation réservée à l'entreprise d'origine : celle qui ne s'est pas
--    inscrite par le formulaire (`inscrite_le` null). Un seul endroit en
--    décide : `facturation_autorisee()`.
-- 3. Numéros de non-conformité propres à chaque entreprise. Les numéros
--    existants ne changent pas ; la suite reprend après le plus grand.
--
-- Aucune ligne existante n'est modifiée. À appliquer AVANT le code.
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Plafond mensuel de l'IA
-- ---------------------------------------------------------------------------
alter table public.entreprises add column if not exists max_ia_mois integer check (max_ia_mois between 1 and 100000);
comment on column public.entreprises.max_ia_mois is 'Demandes à l''IA par mois civil ; null = sans limite.';
alter table securionis_prive.plateforme_reglages
  add column if not exists max_ia_depart integer not null default 200 check (max_ia_depart between 1 and 100000);

create or replace function public.consommer_quota_ia(p_utilisateur uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare societe uuid; limite integer;
  fin timestamptz := (date_trunc('month', clock_timestamp() at time zone 'Europe/Zurich') + interval '1 month') at time zone 'Europe/Zurich';
begin
  select e.id, e.max_ia_mois into societe, limite
  from public.profiles p join public.entreprises e on e.id = p.entreprise_id
  where p.id = p_utilisateur and p.desactive_le is null and e.suspendue_le is null;
  if societe is null then return false; end if;
  if limite is null then return true; end if;
  -- Une seule instruction, sous verrou de ligne : le plafond est exact.
  insert into public.rate_limits as r (cle, compteur, fenetre_fin) values ('ia-entreprise:' || societe::text, 1, fin)
  on conflict (cle) do update set compteur = case when r.fenetre_fin <= clock_timestamp() then 1 else r.compteur + 1 end, fenetre_fin = fin
    where r.fenetre_fin <= clock_timestamp() or r.compteur < limite;
  return found;
end $$;
revoke all on function public.consommer_quota_ia(uuid) from public, anon, authenticated;
grant execute on function public.consommer_quota_ia(uuid) to service_role;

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
  insert into public.entreprises(nom, email, inscrite_le, max_comptes, max_emails_jour, max_ia_mois)
  values (i.entreprise_nom, i.email, now(), r.max_comptes_depart, r.max_emails_depart, r.max_ia_depart) returning id into societe;
  update public.profiles set entreprise_id = societe, role = 'administrateur', nom = i.nom, updated_at = now() where id = p_utilisateur;
  if not found then raise exception 'INSCRIPTION_INVALIDE' using errcode = '22023'; end if;
  perform securionis_prive.copier_referentiel(r.entreprise_modele, societe);
  update securionis_prive.inscriptions_entreprises set terminee_le = now(), entreprise_id = societe, utilisateur_id = p_utilisateur where id = i.id;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_utilisateur, 'register_entreprise', 'entreprises', societe, jsonb_build_object('nom', i.entreprise_nom));
  return societe;
end $$;

create or replace function public.plateforme_etat() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  return jsonb_build_object(
    'inscriptions_ouvertes', (select inscriptions_ouvertes from securionis_prive.plateforme_reglages),
    'max_entreprises', (select max_entreprises from securionis_prive.plateforme_reglages),
    'entreprises', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'nom', e.nom, 'depuis', coalesce(e.inscrite_le, e.created_at), 'inscrite', e.inscrite_le is not null,
        'suspendue_le', e.suspendue_le, 'max_comptes', e.max_comptes, 'max_emails_jour', e.max_emails_jour, 'max_ia_mois', e.max_ia_mois,
        'ia_mois', coalesce((select l.compteur from public.rate_limits l where l.cle = 'ia-entreprise:' || e.id::text and l.fenetre_fin > now()), 0),
        'protegee', exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.entreprise_id = e.id),
        'documents_manquants', (select count(*) from securionis_prive.documents_manquants(e.id)),
        'comptes', (select count(*) from public.profiles p where p.entreprise_id = e.id and p.desactive_le is null)
      ) order by e.created_at, e.id), '[]'::jsonb) from public.entreprises e)
  );
end $$;

drop function if exists public.plateforme_modifier_entreprise(uuid, uuid, boolean, integer, integer);
drop function if exists public.plateforme_modifier_entreprise(uuid, uuid, boolean, integer, integer, integer);
create function public.plateforme_modifier_entreprise(p_acteur uuid, p_entreprise uuid, p_suspendue boolean, p_max_comptes integer, p_max_emails integer, p_max_ia integer default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform securionis_prive.exiger_superutilisateur(p_acteur);
  -- L'entreprise du superutilisateur ne peut être ni suspendue ni limitée.
  if exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.entreprise_id = p_entreprise) then
    raise exception 'ENTREPRISE_PROTEGEE' using errcode = '23514';
  end if;
  update public.entreprises set max_comptes = p_max_comptes, max_emails_jour = p_max_emails, max_ia_mois = p_max_ia,
    suspendue_le = case when p_suspendue then coalesce(suspendue_le, now()) end
  where id = p_entreprise;
  if not found then raise exception 'ENTREPRISE_INTROUVABLE' using errcode = 'P0002'; end if;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_acteur, 'plateforme_modifier_entreprise', 'entreprises', p_entreprise,
    jsonb_build_object('suspendue', p_suspendue, 'max_comptes', p_max_comptes, 'max_emails_jour', p_max_emails, 'max_ia_mois', p_max_ia));
end $$;
revoke all on function public.plateforme_modifier_entreprise(uuid, uuid, boolean, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.plateforme_modifier_entreprise(uuid, uuid, boolean, integer, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Facturation réservée
-- ---------------------------------------------------------------------------
create or replace function public.facturation_autorisee() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.entreprises where id = public.user_entreprise() and inscrite_le is null)
$$;
revoke all on function public.facturation_autorisee() from public, anon, authenticated;
grant execute on function public.facturation_autorisee() to authenticated;

create or replace function securionis_prive.facturation_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_entreprise uuid;
begin
  if auth.uid() is null or not coalesce(public.session_mfa_valide(), false) then
    raise exception 'Session MFA requise' using errcode = '42501';
  end if;
  if coalesce(public.user_role(), '') <> 'administrateur' then
    raise exception 'Réservé à l''administrateur' using errcode = '42501';
  end if;
  v_entreprise := public.user_entreprise();
  if v_entreprise is null then
    raise exception 'Entreprise requise' using errcode = '42501';
  end if;
  if not public.facturation_autorisee() then
    raise exception 'La facturation n''est pas disponible pour votre entreprise' using errcode = '42501';
  end if;
  return v_entreprise;
end $$;

do $$ declare t text; begin
  foreach t in array array['facturation_parametres', 'clients', 'prestations', 'factures', 'facture_lignes', 'facture_sources', 'facturation_executions'] loop
    execute format('drop policy if exists facturation_autorisee on public.%I', t);
    execute format('create policy facturation_autorisee on public.%I as restrictive for all to authenticated
      using ((select public.facturation_autorisee())) with check ((select public.facturation_autorisee()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Numéros de non-conformité par entreprise
-- ---------------------------------------------------------------------------
create table if not exists securionis_prive.compteurs_nc (
  entreprise_id uuid primary key references public.entreprises(id),
  dernier integer not null check (dernier >= 0)
);
alter table securionis_prive.compteurs_nc enable row level security;
revoke all on securionis_prive.compteurs_nc from public, anon, authenticated, service_role;

-- Aucune NC ne doit naître entre la lecture du dernier numéro et le déclencheur.
lock table public.ecarts in share row exclusive mode;
insert into securionis_prive.compteurs_nc(entreprise_id, dernier)
select c.entreprise_id, max(e.numero) from public.ecarts e join public.chantiers c on c.id = e.chantier_id
where c.entreprise_id is not null group by 1
on conflict (entreprise_id) do nothing;

create or replace function public.numeroter_ecart() returns trigger
language plpgsql security definer set search_path = '' as $$
declare societe uuid;
begin
  select entreprise_id into societe from public.chantiers where id = new.chantier_id;
  -- Chantier inconnu : la ligne sera refusée par les autres gardes.
  if societe is null then return new; end if;
  insert into securionis_prive.compteurs_nc as n (entreprise_id, dernier) values (societe, 1)
  on conflict (entreprise_id) do update set dernier = n.dernier + 1
  returning n.dernier into new.numero;
  return new;
end $$;
revoke all on function public.numeroter_ecart() from public, anon, authenticated;
drop trigger if exists numeroter_ecart on public.ecarts;
create trigger numeroter_ecart before insert on public.ecarts for each row execute function public.numeroter_ecart();

commit;
