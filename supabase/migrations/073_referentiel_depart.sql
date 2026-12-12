-- 073 : checklist et documents de départ de chaque nouvelle entreprise.
--
-- Une entreprise inscrite reçoit SA copie des points standards actifs, avec
-- leurs catégories et thèmes, dans la transaction qui la crée : elle n'existe
-- jamais sans checklist. Elle modifie sa copie sans toucher à l'original.
--
-- Les fichiers ne se copient pas en SQL : la transaction pose une file, le
-- serveur copie chaque fichier puis inscrit le document. Interrompue, la copie
-- reprend où elle en était ; un document supprimé ensuite ne revient pas.
--
-- Aucune ligne existante n'est modifiée. L'entreprise modèle est seulement lue.
begin;
set local lock_timeout = '5s';

alter table securionis_prive.plateforme_reglages
  add column if not exists entreprise_modele uuid references public.entreprises(id);
update securionis_prive.plateforme_reglages
set entreprise_modele = (select id from public.entreprises where inscrite_le is null)
where unique_ligne and entreprise_modele is null
  and (select count(*) from public.entreprises where inscrite_le is null) = 1;

-- Liste fermée : un document ajouté plus tard par l'entreprise modèle reste
-- chez elle. Sans clé étrangère, pour ne rien changer à ses suppressions.
create table if not exists securionis_prive.documents_depart (
  source_id uuid primary key,
  genre text not null check (genre in ('bibliotheque', 'point'))
);
create table if not exists securionis_prive.documents_a_copier (
  entreprise_id uuid not null references public.entreprises(id),
  source_id uuid not null,
  copie_le timestamptz,
  primary key (entreprise_id, source_id)
);
alter table securionis_prive.documents_depart enable row level security;
alter table securionis_prive.documents_a_copier enable row level security;
revoke all on securionis_prive.documents_depart, securionis_prive.documents_a_copier from public, anon, authenticated, service_role;

-- Composition initiale, une seule fois. « Construction Villeneuve » concerne un
-- chantier de l'entreprise modèle : il n'est pas distribué.
insert into securionis_prive.documents_depart(source_id, genre)
select d.id, 'bibliotheque' from public.base_documentaire d, securionis_prive.plateforme_reglages r
where d.entreprise_id = r.entreprise_modele and d.titre <> 'Construction Villeneuve'
  and not exists (select 1 from securionis_prive.documents_depart)
union all
select d.id, 'point' from public.point_controle_documents d join public.points_controle p on p.id = d.point_controle_id, securionis_prive.plateforme_reglages r
where p.entreprise_id = r.entreprise_modele and p.actif and not p.is_custom
  and not exists (select 1 from securionis_prive.documents_depart);

-- ---------------------------------------------------------------------------
-- 1. Copie de la checklist.
-- ---------------------------------------------------------------------------
-- Identifiant dérivé de la source et de l'entreprise : la correspondance entre
-- original et copie se recalcule, sans table ni colonne supplémentaire.
create or replace function securionis_prive.id_copie(p_source uuid, p_entreprise uuid) returns uuid
language sql immutable set search_path = '' as $$
  select overlay(overlay(md5(p_source::text || p_entreprise::text) placing '8' from 13) placing '8' from 17)::uuid
$$;
revoke all on function securionis_prive.id_copie(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function securionis_prive.copier_referentiel(p_modele uuid, p_entreprise uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.categories(id, entreprise_id, phase_id, libelle, is_custom, actif)
  select securionis_prive.id_copie(c.id, p_entreprise), p_entreprise, c.phase_id, c.libelle, c.is_custom, c.actif
  from public.categories c where c.entreprise_id = p_modele
    and exists (select 1 from public.points_controle p left join public.themes t on t.id = p.theme_id
      where p.entreprise_id = p_modele and p.actif and not p.is_custom and c.id in (p.categorie_id, t.categorie_id));
  insert into public.themes(id, entreprise_id, categorie_id, libelle, actif)
  select securionis_prive.id_copie(t.id, p_entreprise), p_entreprise, securionis_prive.id_copie(t.categorie_id, p_entreprise), t.libelle, t.actif
  from public.themes t where t.entreprise_id = p_modele
    and exists (select 1 from public.points_controle p where p.theme_id = t.id and p.entreprise_id = p_modele and p.actif and not p.is_custom);
  insert into public.points_controle(id, entreprise_id, phase_id, categorie_id, theme_id, intitule, critere, base_legale, objet, explications, famille, mots_cles, is_custom, actif)
  select securionis_prive.id_copie(p.id, p_entreprise), p_entreprise, p.phase_id, securionis_prive.id_copie(p.categorie_id, p_entreprise),
    securionis_prive.id_copie(p.theme_id, p_entreprise), p.intitule, p.critere, p.base_legale, p.objet, p.explications, p.famille, p.mots_cles, false, true
  from public.points_controle p where p.entreprise_id = p_modele and p.actif and not p.is_custom;
  if not found then raise exception 'REFERENTIEL_ABSENT' using errcode = 'P0002'; end if;
  insert into securionis_prive.documents_a_copier(entreprise_id, source_id)
  select p_entreprise, source_id from securionis_prive.documents_depart;
end $$;
revoke all on function securionis_prive.copier_referentiel(uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Copie des documents. Un document retiré chez le modèle disparaît de la file.
-- ---------------------------------------------------------------------------
create or replace function securionis_prive.documents_manquants(p_entreprise uuid)
returns table(source_id uuid, genre text, url text, source text, cible text)
language sql stable security definer set search_path = '' as $$
  with file as (
    select f.source_id, d.genre, coalesce(b.fichier_url, c.fichier_url) as url,
      case d.genre when 'bibliotheque' then 'base-documentaire/' || p_entreprise
        else 'points-controle/' || p_entreprise || '/' || securionis_prive.id_copie(c.point_controle_id, p_entreprise) end as dossier
    from securionis_prive.documents_a_copier f join securionis_prive.documents_depart d on d.source_id = f.source_id
    left join public.base_documentaire b on d.genre = 'bibliotheque' and b.id = f.source_id
    left join public.point_controle_documents c on d.genre = 'point' and c.id = f.source_id
    where f.entreprise_id = p_entreprise and f.copie_le is null
  ), chemins as (
    select file.*, regexp_replace(split_part(file.url, '?', 1), '^https://[^/]+/storage/v1/object/public/rapports/', '') as chemin
    from file where file.url is not null
  )
  select ch.source_id, ch.genre, ch.url, ch.chemin,
    ch.dossier || '/' || securionis_prive.id_copie(ch.source_id, p_entreprise) || coalesce(lower(substring(ch.chemin from '\.[A-Za-z0-9]{1,5}$')), '')
  from chemins ch
$$;
revoke all on function securionis_prive.documents_manquants(uuid) from public, anon, authenticated, service_role;

create or replace function public.documents_depart_manquants(p_entreprise uuid) returns table(source_id uuid, source text, cible text)
language sql stable security definer set search_path = '' as $$
  select m.source_id, m.source, m.cible from securionis_prive.documents_manquants(p_entreprise) m order by m.genre, m.source_id
$$;

-- Inscrit un document dont le fichier est déjà copié. Rejouable.
create or replace function public.enregistrer_document_depart(p_entreprise uuid, p_source uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare m record; copie uuid := securionis_prive.id_copie(p_source, p_entreprise); adresse text;
begin
  perform 1 from securionis_prive.documents_a_copier where entreprise_id = p_entreprise and source_id = p_source and copie_le is null for update;
  if not found then return false; end if;
  select * into m from securionis_prive.documents_manquants(p_entreprise) d where d.source_id = p_source;
  if m.source_id is null then return false; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'rapports' and name = m.cible) then
    raise exception 'FICHIER_ABSENT' using errcode = 'P0002';
  end if;
  adresse := left(split_part(m.url, '?', 1), length(split_part(m.url, '?', 1)) - length(m.source)) || m.cible;
  if m.genre = 'bibliotheque' then
    insert into public.base_documentaire(id, entreprise_id, titre, source, reference, description, fichier_url, fichier_nom, fichier_taille, type_fichier)
    select copie, p_entreprise, b.titre, b.source, b.reference, b.description, adresse, b.fichier_nom, b.fichier_taille, b.type_fichier
    from public.base_documentaire b where b.id = p_source;
    insert into public.point_controle_doc_liens(document_id, point_controle_id)
    select copie, p.id from public.point_controle_doc_liens l
    join public.points_controle p on p.id = securionis_prive.id_copie(l.point_controle_id, p_entreprise) and p.entreprise_id = p_entreprise
    where l.document_id = p_source;
  else
    insert into public.point_controle_documents(id, point_controle_id, nom, fichier_url, fichier_nom, fichier_taille, ordre)
    select copie, p.id, d.nom, adresse, d.fichier_nom, d.fichier_taille, d.ordre from public.point_controle_documents d
    join public.points_controle p on p.id = securionis_prive.id_copie(d.point_controle_id, p_entreprise) and p.entreprise_id = p_entreprise
    where d.id = p_source;
  end if;
  update securionis_prive.documents_a_copier set copie_le = now() where entreprise_id = p_entreprise and source_id = p_source;
  return true;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.documents_depart_manquants(uuid)', 'public.enregistrer_document_depart(uuid,uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Un administrateur modifie aussi les points standards de sa copie. La production
-- applique déjà cette règle ; la 011, seule trace au dépôt, la limitait aux
-- points personnalisés. La frontière d'entreprise (062) reste en plus.
alter policy pc_update_admin on public.points_controle
  using (public.user_role() = 'administrateur') with check (public.user_role() = 'administrateur');

-- ---------------------------------------------------------------------------
-- 3. Fonctions de la 072 complétées.
-- ---------------------------------------------------------------------------
-- Sans modèle, aucune inscription : l'entreprise arriverait sans checklist.
create or replace function securionis_prive.places_ouvertes() returns boolean
language sql stable security definer set search_path = '' as $$
  select r.inscriptions_ouvertes and r.entreprise_modele is not null
    and (select count(*) from public.entreprises where inscrite_le is not null) < r.max_entreprises
  from securionis_prive.plateforme_reglages r;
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
  perform securionis_prive.copier_referentiel(r.entreprise_modele, societe);
  update securionis_prive.inscriptions_entreprises set terminee_le = now(), entreprise_id = societe, utilisateur_id = p_utilisateur where id = i.id;
  insert into public.audit_logs(user_id, action, resource, resource_id, details)
  values (p_utilisateur, 'register_entreprise', 'entreprises', societe, jsonb_build_object('nom', i.entreprise_nom));
  return societe;
end $$;

-- Ajoute le nombre de documents de départ encore à copier.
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
        'documents_manquants', (select count(*) from securionis_prive.documents_manquants(e.id)),
        'comptes', (select count(*) from public.profiles p where p.entreprise_id = e.id and p.desactive_le is null)
      ) order by e.created_at, e.id), '[]'::jsonb) from public.entreprises e)
  );
end $$;
commit;
