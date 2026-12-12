-- 077 — Déclaration de confidentialité et durées de conservation tenues
--
-- 1. Le superutilisateur publie le texte relu. Une version publiée ne se
--    modifie ni ne se supprime ; la plus récente est en vigueur.
-- 2. Un passage quotidien efface ce que la déclaration promet d'effacer :
--    connexions après 90 jours sans usage, demandes d'inscription inachevées
--    7 jours après l'expiration du lien, compteurs d'usage après un jour.
--
-- Aucune donnée d'une entreprise (chantiers, visites, rapports, comptes
-- rattachés, journal) n'est concernée. Aucune ligne n'est modifiée ici :
-- l'effacement n'a lieu qu'à l'appel de la fonction. À appliquer AVANT le code.
begin;
set local lock_timeout = '5s';

create table if not exists securionis_prive.declarations (
  version integer primary key check (version > 0),
  texte text not null check (length(texte) between 500 and 60000),
  publie_le timestamptz not null default now(),
  publie_par uuid not null
);
alter table securionis_prive.declarations enable row level security;
revoke all on securionis_prive.declarations from public, anon, authenticated, service_role;
-- Même garde que les contrats (076) : ni modification ni suppression.
drop trigger if exists declaration_immuable on securionis_prive.declarations;
create trigger declaration_immuable before update or delete on securionis_prive.declarations
  for each row execute function securionis_prive.contrat_immuable();

create or replace function public.declaration_confidentialite() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', version, 'texte', texte, 'publie_le', publie_le)
  from securionis_prive.declarations order by version desc limit 1
$$;

create or replace function public.declaration_publiee() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from securionis_prive.declarations)
$$;

create or replace function public.plateforme_publier_declaration(p_texte text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare derniere securionis_prive.declarations%rowtype; v integer;
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  perform 1 from securionis_prive.plateforme_reglages for update; -- une publication à la fois
  select * into derniere from securionis_prive.declarations order by version desc limit 1;
  if derniere.texte = p_texte then return derniere.version; end if; -- rejeu
  insert into securionis_prive.declarations(version, texte, publie_par)
  values (coalesce(derniere.version, 0) + 1, p_texte, auth.uid()) returning version into v;
  insert into public.audit_logs(user_id, action, resource, details)
  values (auth.uid(), 'plateforme_publier_declaration', 'plateforme', jsonb_build_object('version', v));
  return v;
end $$;

-- Durées annoncées par la déclaration : les changer ici demande de la republier.
create or replace function public.purger_donnees_expirees() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare connexions bigint; codes bigint; demandes bigint; comptes bigint; compteurs bigint;
begin
  -- `updated_at` avance à chaque renouvellement : une session en usage reste.
  delete from auth.sessions where coalesce(updated_at, created_at) < now() - interval '90 days';
  get diagnostics connexions = row_count;
  -- Les demandes de code du second facteur gardent aussi l'adresse IP.
  delete from auth.mfa_challenges where created_at < now() - interval '90 days';
  get diagnostics codes = row_count;

  delete from securionis_prive.inscriptions_entreprises where terminee_le is null and expire_le < now() - interval '7 days';
  get diagnostics demandes = row_count;
  -- Compte créé par une inscription jamais terminée : sans entreprise, il n'a
  -- aucun droit ni aucune donnée. Gardé tant qu'une demande peut le reprendre.
  delete from auth.users u using public.profiles p
  where p.id = u.id and p.entreprise_id is null and u.raw_app_meta_data->>'cree_par' = 'inscription'
    and u.created_at < now() - interval '8 days'
    and not exists (select 1 from securionis_prive.inscriptions_entreprises i where i.email = lower(u.email) or i.utilisateur_id = u.id)
    and not exists (select 1 from securionis_prive.plateforme_administrateurs a where a.utilisateur_id = u.id);
  get diagnostics comptes = row_count;

  delete from public.rate_limits where fenetre_fin < now() - interval '1 day';
  get diagnostics compteurs = row_count;
  return jsonb_build_object('connexions', connexions, 'codes', codes, 'demandes', demandes, 'comptes', comptes, 'compteurs', compteurs);
end $$;

revoke all on function public.declaration_confidentialite(), public.declaration_publiee(), public.plateforme_publier_declaration(text), public.purger_donnees_expirees()
  from public, anon, authenticated, service_role;
grant execute on function public.plateforme_publier_declaration(text) to authenticated;
grant execute on function public.declaration_confidentialite(), public.declaration_publiee(), public.purger_donnees_expirees() to service_role;

commit;
