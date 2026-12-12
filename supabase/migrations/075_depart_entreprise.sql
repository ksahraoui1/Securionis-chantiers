-- 075 — Départ d'une entreprise
--
-- 1. Une entreprise inscrite peut annoncer son départ : ses données passent en
--    lecture seule, pour tous les rôles, et restent exportables.
-- 2. Trois mois plus tard au moins, et quinze jours au moins après un
--    avertissement réellement envoyé, le superutilisateur peut confirmer la
--    destruction. Sans confirmation, rien n'est jamais détruit.
-- 3. L'entreprise d'origine (`inscrite_le` null), celle du superutilisateur et
--    l'entreprise modèle sont exclues, à chaque étape.
--
-- Aucune ligne existante n'est modifiée. À appliquer AVANT le code.
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Registre des départs. Il survit à l'entreprise : nom, dates et nombres,
--    pour prouver la destruction. Aucune donnée personnelle après celle-ci.
-- ---------------------------------------------------------------------------
create table if not exists securionis_prive.departs_entreprises (
  entreprise_id uuid primary key,
  nom text not null,
  inscrite_le timestamptz not null, -- l'entreprise d'origine n'en a pas
  demande_le timestamptz not null default now(),
  demande_par uuid,
  prevue_le timestamptz not null,
  annoncee_le timestamptz,
  proprietaire_informe_le timestamptz,
  avertie_le timestamptz,
  proprietaire_sollicite_le timestamptz,
  confirmee_le timestamptz,
  confirmee_par uuid,
  execution bigint,
  detruite_le timestamptz,
  bilan jsonb,
  check (detruite_le is null or (confirmee_le is not null and avertie_le is not null))
);
-- Fichiers laissés par une entreprise détruite : l'API Storage les retire
-- ensuite, avec reprise possible.
create table if not exists securionis_prive.fichiers_a_detruire (
  bucket_id text not null, name text not null, entreprise_id uuid not null,
  primary key (bucket_id, name)
);
alter table securionis_prive.departs_entreprises enable row level security;
alter table securionis_prive.fichiers_a_detruire enable row level security;
revoke all on securionis_prive.departs_entreprises, securionis_prive.fichiers_a_detruire
  from public, anon, authenticated, service_role;

create or replace function securionis_prive.depart_autorise(p_entreprise uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.entreprises where id = p_entreprise and inscrite_le is not null)
    and not exists (select 1 from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.entreprise_id = p_entreprise)
    and not exists (select 1 from securionis_prive.plateforme_reglages where entreprise_modele = p_entreprise)
$$;

-- Jamais avant l'avertissement, ni moins de quinze jours après lui.
create or replace function securionis_prive.destruction_possible_le(d securionis_prive.departs_entreprises) returns timestamptz
language sql immutable set search_path = '' as $$
  select case when d.avertie_le is not null then greatest(d.prevue_le, d.avertie_le + interval '15 days') end
$$;

-- Vrai seulement dans la transaction qui détruit, jamais pour une autre.
create or replace function securionis_prive.en_destruction() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from securionis_prive.departs_entreprises where execution = txid_current())
$$;

-- ---------------------------------------------------------------------------
-- 2. Ce qui appartient à une entreprise, table par table ($1 = entreprise).
--    Sert à l'export et à la destruction, dans cet ordre. Une table absente
--    d'ici bloque la destruction : elle doit être ajoutée en connaissance.
-- ---------------------------------------------------------------------------
create or replace function securionis_prive.perimetres() returns table(rang integer, nom text, condition text, exportable boolean)
language sql immutable set search_path = '' as $$
  with c(chantier, visite, ecart, comparaison, point, compte, facture) as (select
    'chantier_id in (select id from public.chantiers where entreprise_id = $1)',
    'visite_id in (select v.id from public.visites v join public.chantiers c on c.id = v.chantier_id where c.entreprise_id = $1)',
    'ecart_id in (select e.id from public.ecarts e join public.chantiers c on c.id = e.chantier_id where c.entreprise_id = $1)',
    'comparaison_id in (select k.id from public.comparaisons k join public.chantiers c on c.id = k.chantier_id where c.entreprise_id = $1)',
    'point_controle_id in (select id from public.points_controle where entreprise_id = $1)',
    'user_id in (select id from public.profiles where entreprise_id = $1)',
    'facture_id in (select id from public.factures where entreprise_id = $1)')
  select x.* from c, lateral (values
    (10, 'comparaison_nc_links', 'annotation_id in (select a.id from public.comparaison_annotations a where a.' || c.comparaison || ')', true),
    (11, 'comparaison_annotations', c.comparaison, true),
    (12, 'comparaisons', c.chantier, true),
    (20, 'ecart_suivis', c.ecart, true),
    (21, 'ecart_pieces', c.ecart, true),
    (22, 'ecart_evenements', c.ecart, true),
    (23, 'ecarts', c.chantier, true),
    (30, 'visite_avenants', c.visite, true),
    (31, 'visite_archives', c.visite, true),
    (32, 'rapport_versions', c.visite, true),
    (33, 'reponses', c.visite, true),
    (40, 'facture_sources', c.facture, true),
    (41, 'facture_lignes', c.facture, true),
    (42, 'factures', 'entreprise_id = $1', true),
    (43, 'prestations', 'entreprise_id = $1', true),
    (44, 'facturation_executions', 'entreprise_id = $1', true),
    (45, 'facturation_parametres', 'entreprise_id = $1', true),
    (50, 'visites', c.chantier, true),
    (51, 'documents', c.chantier, true),
    (52, 'destinataires', c.chantier, true),
    (53, 'chantier_inspecteurs', c.chantier, true),
    (54, 'chantiers', 'entreprise_id = $1', true),
    (55, 'clients', 'entreprise_id = $1', true),
    (60, 'point_controle_doc_liens', c.point, true),
    (61, 'point_controle_documents', c.point, true),
    (62, 'points_controle', 'entreprise_id = $1', true),
    (63, 'themes', 'entreprise_id = $1', true),
    (64, 'categories', 'entreprise_id = $1', true),
    (65, 'base_documentaire', 'entreprise_id = $1', true),
    (70, 'push_subscriptions', c.compte, false),
    (71, 'subscriptions', c.compte, false),
    (72, 'audit_logs', '(entreprise_id = $1 or ' || c.compte || ')', true),
    (80, 'profiles', 'entreprise_id = $1', true),
    (90, 'entreprises', 'id = $1', true)
  ) as x(rang, nom, condition, exportable)
$$;

-- `rapports` et `visite-photos` sont rangés par chantier ou par entreprise ;
-- `ecart-preuves` et `factures` commencent par l'entreprise.
create or replace function securionis_prive.fichiers_entreprise(p_entreprise uuid) returns table(bucket_id text, name text, taille bigint)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name, (to_jsonb(o) #>> '{metadata,size}')::bigint from storage.objects o
  where case when o.bucket_id in ('rapports', 'visite-photos') then securionis_prive.entreprise_fichier(o.bucket_id, o.name) = p_entreprise
    when o.bucket_id in ('ecart-preuves', 'factures') then split_part(o.name, '/', 1) = p_entreprise::text else false end
$$;

-- ---------------------------------------------------------------------------
-- 3. Lecture seule : la base refuse toute écriture, serveur compris. Seul le
--    journal d'audit continue.
-- ---------------------------------------------------------------------------
create or replace function public.refuser_ecriture_depart() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l jsonb; societe uuid;
  reglages constant text[] := array['suspendue_le', 'max_comptes', 'max_emails_jour', 'max_ia_mois', 'updated_at'];
begin
  -- Aucun départ en cours : rien d'autre n'est calculé.
  if not exists (select 1 from securionis_prive.departs_entreprises where detruite_le is null) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  l := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  societe := case
    when tg_table_name = 'entreprises' then (l->>'id')::uuid
    when l ? 'entreprise_id' then (l->>'entreprise_id')::uuid
    when l ? 'chantier_id' then securionis_prive.entreprise_ligne('chantiers', (l->>'chantier_id')::uuid)
    when l ? 'visite_id' then securionis_prive.entreprise_ligne('visites', (l->>'visite_id')::uuid)
    when l ? 'ecart_id' then securionis_prive.entreprise_ligne('ecarts', (l->>'ecart_id')::uuid)
    when l ? 'comparaison_id' then securionis_prive.entreprise_ligne('comparaisons', (l->>'comparaison_id')::uuid)
    when l ? 'annotation_id' then securionis_prive.entreprise_ligne('comparaison_annotations', (l->>'annotation_id')::uuid)
    when l ? 'point_controle_id' then securionis_prive.entreprise_ligne('points_controle', (l->>'point_controle_id')::uuid)
    when l ? 'facture_id' then (select f.entreprise_id from public.factures f where f.id = (l->>'facture_id')::uuid)
    when l ? 'user_id' then securionis_prive.entreprise_ligne('profiles', (l->>'user_id')::uuid)
  end;
  if exists (select 1 from securionis_prive.departs_entreprises d where d.entreprise_id = societe and d.detruite_le is null and d.execution is distinct from txid_current())
    -- Le superutilisateur garde la suspension et les limites.
    and not (tg_table_name = 'entreprises' and tg_op = 'UPDATE' and to_jsonb(new) - reglages = to_jsonb(old) - reglages) then
    raise exception 'Votre entreprise a annoncé son départ : ses données sont en lecture seule.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$ declare t text; begin
  for t in select nom from securionis_prive.perimetres() where nom <> 'audit_logs' loop
    execute format('drop trigger if exists a_depart_lecture_seule on public.%I', t);
    execute format('create trigger a_depart_lecture_seule before insert or update or delete on public.%I for each row execute function public.refuser_ecriture_depart()', t);
  end loop;
end $$;

-- Les constats clôturés, archives, versions et pièces restent indestructibles,
-- sauf dans la transaction qui détruit leur entreprise. Les corps existants
-- sont conservés tels quels ; seule cette garde est ajoutée à leur début. Les
-- rôles de l'API ne l'atteignent jamais.
do $$ declare f record; corps text; begin
  for f in select p.oid, p.proname, p.prosrc from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('refuser_mutation_version_rapport', 'proteger_piece_ecart', 'proteger_cloture_visite', 'proteger_ecart_visite', 'proteger_reponse_visite') loop
    continue when f.prosrc like '%en_destruction()%';
    corps := regexp_replace(f.prosrc, '\mbegin\M', $g$begin
  if tg_op = 'DELETE' then if current_user not in ('anon', 'authenticated', 'service_role') then
    if securionis_prive.en_destruction() then return old; end if; end if; end if;$g$);
    execute replace(pg_get_functiondef(f.oid), f.prosrc, corps);
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%en_destruction()%') <> 5 then
    raise exception 'Gardes de suppression incomplètes';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Côté entreprise
-- ---------------------------------------------------------------------------
create or replace function public.etat_depart() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('demande_le', d.demande_le, 'avertie_le', d.avertie_le, 'confirmee', d.confirmee_le is not null,
    'destruction_le', coalesce(securionis_prive.destruction_possible_le(d), d.prevue_le))
  from securionis_prive.departs_entreprises d where d.entreprise_id = public.user_entreprise() and d.detruite_le is null
$$;

drop policy if exists depart_lecture_seule_insert on storage.objects;
drop policy if exists depart_lecture_seule_update on storage.objects;
drop policy if exists depart_lecture_seule_delete on storage.objects;
create policy depart_lecture_seule_insert on storage.objects as restrictive for insert to authenticated with check ((select public.etat_depart()) is null);
create policy depart_lecture_seule_update on storage.objects as restrictive for update to authenticated using ((select public.etat_depart()) is null) with check ((select public.etat_depart()) is null);
create policy depart_lecture_seule_delete on storage.objects as restrictive for delete to authenticated using ((select public.etat_depart()) is null);

create or replace function securionis_prive.administrateur_de() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.session_mfa_valide(), false) or coalesce(public.user_role(), '') <> 'administrateur' or public.user_entreprise() is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return public.user_entreprise();
end $$;

create or replace function public.depart_possible() returns boolean
language sql stable security definer set search_path = '' as $$
  select securionis_prive.depart_autorise(securionis_prive.administrateur_de())
$$;

create or replace function public.exporter_table(p_table text) returns jsonb
language plpgsql stable security definer set search_path = '' set statement_timeout = '60s' as $$
declare societe uuid := securionis_prive.administrateur_de(); filtre text; resultat jsonb;
begin
  select condition into filtre from securionis_prive.perimetres() where nom = p_table and exportable;
  if filtre is null then raise exception 'Table inconnue' using errcode = '22023'; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t) - ''search_vector''), ''[]''::jsonb) from public.%I t where %s', p_table, filtre) into resultat using societe;
  return resultat;
end $$;

create or replace function public.exporter_fichiers() returns jsonb
language sql stable security definer set search_path = '' set statement_timeout = '60s' as $$
  select coalesce(jsonb_agg(jsonb_build_object('bucket', f.bucket_id, 'chemin', f.name, 'taille', f.taille) order by f.bucket_id, f.name), '[]'::jsonb)
  from securionis_prive.fichiers_entreprise(securionis_prive.administrateur_de()) f
$$;

create or replace function securionis_prive.enregistrer_depart(p_entreprise uuid, p_acteur uuid, p_nom text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare e public.entreprises%rowtype;
begin
  select * into e from public.entreprises where id = p_entreprise for update;
  if e.id is null or not securionis_prive.depart_autorise(p_entreprise) then raise exception 'DEPART_INTERDIT' using errcode = '23514'; end if;
  if btrim(coalesce(p_nom, '')) <> btrim(e.nom) then raise exception 'NOM_DIFFERENT' using errcode = '22023'; end if;
  insert into securionis_prive.departs_entreprises(entreprise_id, nom, inscrite_le, demande_par, prevue_le)
  values (e.id, e.nom, e.inscrite_le, p_acteur, (date_trunc('day', now() at time zone 'Europe/Zurich') + interval '3 months') at time zone 'Europe/Zurich')
  on conflict (entreprise_id) do nothing;
  if not found then return; end if; -- rejeu : la première date reste
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_acteur, 'demander_depart', 'entreprises', e.id, jsonb_build_object('nom', e.nom));
end $$;

create or replace function securionis_prive.retirer_depart(p_entreprise uuid, p_acteur uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from securionis_prive.departs_entreprises where entreprise_id = p_entreprise and confirmee_le is null;
  if not found then raise exception 'DEPART_INTROUVABLE' using errcode = 'P0002'; end if;
  insert into public.audit_logs(user_id, action, resource, resource_id) values (p_acteur, 'annuler_depart', 'entreprises', p_entreprise);
end $$;

create or replace function public.demander_depart(p_nom text) returns void
language sql volatile security definer set search_path = '' as $$
  select securionis_prive.enregistrer_depart(securionis_prive.administrateur_de(), auth.uid(), p_nom)
$$;
create or replace function public.annuler_depart() returns void
language sql volatile security definer set search_path = '' as $$
  select securionis_prive.retirer_depart(securionis_prive.administrateur_de(), auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- 5. Côté superutilisateur, sur sa propre session (second facteur exigé)
-- ---------------------------------------------------------------------------
create or replace function public.plateforme_departs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'entreprise_id', d.entreprise_id, 'nom', d.nom, 'demande_le', d.demande_le, 'prevue_le', d.prevue_le, 'avertie_le', d.avertie_le,
      'possible_le', securionis_prive.destruction_possible_le(d), 'possible', coalesce(securionis_prive.destruction_possible_le(d) <= now(), false),
      'confirmee_le', d.confirmee_le, 'detruite_le', d.detruite_le,
      'dernier_export_le', (select max(a.created_at) from public.audit_logs a where a.entreprise_id = d.entreprise_id and a.action = 'export_entreprise'),
      'fichiers_restants', (select count(*) from securionis_prive.fichiers_a_detruire f where f.entreprise_id = d.entreprise_id)
    ) order by d.demande_le desc), '[]'::jsonb) from securionis_prive.departs_entreprises d);
end $$;

create or replace function public.plateforme_enregistrer_depart(p_entreprise uuid, p_nom text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  perform securionis_prive.enregistrer_depart(p_entreprise, auth.uid(), p_nom);
end $$;

create or replace function public.plateforme_annuler_depart(p_entreprise uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  perform securionis_prive.retirer_depart(p_entreprise, auth.uid());
end $$;

-- La confirmation seule ; l'exécution suit, par le serveur.
create or replace function public.plateforme_confirmer_destruction(p_entreprise uuid, p_nom text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare d securionis_prive.departs_entreprises%rowtype;
begin
  if not public.est_superutilisateur() then raise exception 'Accès refusé' using errcode = '42501'; end if;
  select * into d from securionis_prive.departs_entreprises where entreprise_id = p_entreprise for update;
  if d.entreprise_id is null or d.detruite_le is not null then raise exception 'DEPART_INTROUVABLE' using errcode = 'P0002'; end if;
  if not securionis_prive.depart_autorise(p_entreprise) then raise exception 'DEPART_INTERDIT' using errcode = '23514'; end if;
  if btrim(coalesce(p_nom, '')) <> btrim(d.nom) then raise exception 'NOM_DIFFERENT' using errcode = '22023'; end if;
  if coalesce(securionis_prive.destruction_possible_le(d) > now(), true) then raise exception 'DESTRUCTION_PREMATUREE' using errcode = '23514'; end if;
  update securionis_prive.departs_entreprises set confirmee_le = coalesce(confirmee_le, now()), confirmee_par = coalesce(confirmee_par, auth.uid()) where entreprise_id = p_entreprise;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (auth.uid(), 'confirmer_destruction', 'entreprises', p_entreprise, jsonb_build_object('nom', d.nom));
end $$;

-- ---------------------------------------------------------------------------
-- 6. Serveur seulement
-- ---------------------------------------------------------------------------
create or replace function public.departs_a_notifier() returns jsonb
language sql stable security definer set search_path = '' as $$
  with d as (select x, x.entreprise_id, x.nom, greatest(x.prevue_le, coalesce(x.avertie_le, now()) + interval '15 days') as avec_delai
    from securionis_prive.departs_entreprises x where x.detruite_le is null),
  proprietaires as (select jsonb_agg(p.email) l from securionis_prive.plateforme_administrateurs a join public.profiles p on p.id = a.utilisateur_id where p.desactive_le is null),
  n as (
    select entreprise_id, nom, 'annonce' as type, (x).prevue_le as le, 1 as rang from d where (x).annoncee_le is null
    union all select entreprise_id, nom, 'proprietaire_informe', (x).prevue_le, 2 from d where (x).proprietaire_informe_le is null
    union all select entreprise_id, nom, 'avertissement', avec_delai, 3 from d where (x).avertie_le is null and now() >= (x).prevue_le - interval '15 days'
    union all select entreprise_id, nom, 'proprietaire_sollicite', avec_delai, 4 from d where (x).proprietaire_sollicite_le is null and (x).confirmee_le is null and securionis_prive.destruction_possible_le(x) <= now())
  select coalesce(jsonb_agg(jsonb_build_object('entreprise_id', n.entreprise_id, 'nom', n.nom, 'type', n.type, 'le', n.le, 'adresses', coalesce(
    case when n.type like 'proprietaire%' then (select l from proprietaires) else coalesce(
      (select jsonb_agg(p.email) from public.profiles p where p.entreprise_id = n.entreprise_id and p.role = 'administrateur' and p.desactive_le is null),
      (select jsonb_build_array(e.email) from public.entreprises e where e.id = n.entreprise_id and e.email is not null)) end, '[]'::jsonb)) order by n.rang), '[]'::jsonb) from n
$$;

create or replace function public.depart_notifie(p_entreprise uuid, p_type text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_type not in ('annonce', 'proprietaire_informe', 'avertissement', 'proprietaire_sollicite') then raise exception 'Type inconnu' using errcode = '22023'; end if;
  update securionis_prive.departs_entreprises set
    annoncee_le = case when p_type = 'annonce' then coalesce(annoncee_le, now()) else annoncee_le end,
    proprietaire_informe_le = case when p_type = 'proprietaire_informe' then coalesce(proprietaire_informe_le, now()) else proprietaire_informe_le end,
    avertie_le = case when p_type = 'avertissement' then coalesce(avertie_le, now()) else avertie_le end,
    proprietaire_sollicite_le = case when p_type = 'proprietaire_sollicite' then coalesce(proprietaire_sollicite_le, now()) else proprietaire_sollicite_le end
  where entreprise_id = p_entreprise and detruite_le is null;
end $$;

-- Tout ou rien : une erreur laisse l'entreprise intacte et en lecture seule.
create or replace function public.detruire_entreprise(p_entreprise uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' set statement_timeout = '300s' set lock_timeout = '10s' as $$
declare d securionis_prive.departs_entreprises%rowtype; x record; n bigint; rendu jsonb := '{}'; comptes uuid[]; adresses jsonb; inconnues text;
begin
  select * into d from securionis_prive.departs_entreprises where entreprise_id = p_entreprise for update;
  if d.entreprise_id is null or d.confirmee_le is null then raise exception 'DESTRUCTION_NON_CONFIRMEE' using errcode = '23514'; end if;
  if d.detruite_le is not null then return jsonb_build_object('adresses', '[]'::jsonb, 'nom', d.nom); end if;
  if coalesce(securionis_prive.destruction_possible_le(d) > now(), true) then raise exception 'DESTRUCTION_PREMATUREE' using errcode = '23514'; end if;
  perform 1 from public.entreprises where id = p_entreprise for update;
  if not securionis_prive.depart_autorise(p_entreprise) then raise exception 'DEPART_INTERDIT' using errcode = '23514'; end if;

  select string_agg(c.relname, ', ') into inconnues from pg_catalog.pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname not in ('phases', 'rate_limits')
    and c.relname not in (select p.nom from securionis_prive.perimetres() p);
  if inconnues is not null then raise exception 'TABLES_NON_COUVERTES : %', inconnues using errcode = '55000'; end if;
  -- Des factures se conservent dix ans : à régler avant toute destruction.
  if exists (select 1 from public.factures where entreprise_id = p_entreprise) then raise exception 'FACTURES_PRESENTES' using errcode = '23514'; end if;

  select coalesce(array_agg(id), '{}'), coalesce(jsonb_agg(email) filter (where role = 'administrateur' and desactive_le is null), '[]'::jsonb)
  into comptes, adresses from public.profiles where entreprise_id = p_entreprise;
  insert into securionis_prive.fichiers_a_detruire(bucket_id, name, entreprise_id)
  select f.bucket_id, f.name, p_entreprise from securionis_prive.fichiers_entreprise(p_entreprise) f on conflict do nothing;
  get diagnostics n = row_count;
  rendu := rendu || jsonb_build_object('fichiers', n);

  update securionis_prive.departs_entreprises set execution = txid_current() where entreprise_id = p_entreprise;
  delete from securionis_prive.preparations_archives where visite_id in
    (select v.id from public.visites v join public.chantiers c on c.id = v.chantier_id where c.entreprise_id = p_entreprise);
  delete from securionis_prive.fichiers_historiques where entreprise_id = p_entreprise;
  delete from securionis_prive.documents_a_copier where entreprise_id = p_entreprise;
  delete from securionis_prive.compteurs_nc where entreprise_id = p_entreprise;
  delete from securionis_prive.inscriptions_entreprises where entreprise_id = p_entreprise or utilisateur_id = any(comptes)
    or email in (select lower(p.email) from public.profiles p where p.id = any(comptes));
  delete from public.rate_limits r where exists (select 1 from unnest(comptes || p_entreprise) i where r.cle like '%' || i::text || '%');
  for x in select * from securionis_prive.perimetres() p where p.rang < 80 order by p.rang loop
    execute format('delete from public.%I where %s', x.nom, x.condition) using p_entreprise;
    get diagnostics n = row_count;
    if n > 0 then rendu := rendu || jsonb_build_object(x.nom, n); end if;
  end loop;
  -- Le profil, les sessions et le second facteur suivent le compte.
  delete from auth.users where id = any(comptes);
  rendu := rendu || jsonb_build_object('comptes', cardinality(comptes));
  if exists (select 1 from public.profiles where entreprise_id = p_entreprise) then raise exception 'Comptes restants' using errcode = '55000'; end if;
  delete from public.entreprises where id = p_entreprise;
  update securionis_prive.departs_entreprises set execution = null, detruite_le = now(), demande_par = null, bilan = rendu where entreprise_id = p_entreprise;
  return jsonb_build_object('adresses', adresses, 'nom', d.nom);
end $$;

-- File des fichiers encore présents ; ceux que le stockage n'a plus en sortent.
create or replace function public.fichiers_a_detruire(p_limite integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from securionis_prive.fichiers_a_detruire f where not exists (select 1 from storage.objects o where o.bucket_id = f.bucket_id and o.name = f.name);
  return (select coalesce(jsonb_agg(jsonb_build_object('bucket', q.bucket_id, 'chemin', q.name)), '[]'::jsonb)
    from (select bucket_id, name from securionis_prive.fichiers_a_detruire order by bucket_id, name limit least(greatest(p_limite, 1), 1000)) q);
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'securionis_prive.depart_autorise(uuid)', 'securionis_prive.destruction_possible_le(securionis_prive.departs_entreprises)', 'securionis_prive.en_destruction()',
    'securionis_prive.perimetres()', 'securionis_prive.fichiers_entreprise(uuid)', 'securionis_prive.administrateur_de()',
    'securionis_prive.enregistrer_depart(uuid,uuid,text)', 'securionis_prive.retirer_depart(uuid,uuid)', 'public.refuser_ecriture_depart()',
    'public.etat_depart()', 'public.depart_possible()', 'public.exporter_table(text)', 'public.exporter_fichiers()', 'public.demander_depart(text)', 'public.annuler_depart()',
    'public.plateforme_departs()', 'public.plateforme_enregistrer_depart(uuid,text)', 'public.plateforme_annuler_depart(uuid)', 'public.plateforme_confirmer_destruction(uuid,text)',
    'public.departs_a_notifier()', 'public.depart_notifie(uuid,text)', 'public.detruire_entreprise(uuid)', 'public.fichiers_a_detruire(integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['public.etat_depart()', 'public.depart_possible()', 'public.exporter_table(text)', 'public.exporter_fichiers()', 'public.demander_depart(text)',
    'public.annuler_depart()', 'public.plateforme_departs()', 'public.plateforme_enregistrer_depart(uuid,text)', 'public.plateforme_annuler_depart(uuid)', 'public.plateforme_confirmer_destruction(uuid,text)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.departs_a_notifier()', 'public.depart_notifie(uuid,text)', 'public.detruire_entreprise(uuid)', 'public.fichiers_a_detruire(integer)'] loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

commit;
