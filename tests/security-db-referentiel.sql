-- Seulement sur la base PostgreSQL jetable, après security-db-inscription.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test
grant select, insert on storage.objects to service_role;

-- Référentiel modèle : un point standard documenté, et tout ce qui ne doit pas partir.
update points_controle set base_legale = 'OTConst', explications = 'Plus de 2 m', mots_cles = '{garde,corps}' where id = 'd1000000-0000-4000-8000-000000000003';
insert into categories(id, entreprise_id, libelle, is_custom) values ('d1000000-0000-4000-8000-000000000011', 'e1000000-0000-4000-8000-000000000001', 'Personnelle', true);
insert into themes(id, entreprise_id, categorie_id, libelle) values ('d1000000-0000-4000-8000-000000000012', 'e1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000011', 'Personnel');
insert into points_controle(id, entreprise_id, categorie_id, theme_id, intitule, is_custom, actif) values
  ('d1000000-0000-4000-8000-000000000013', 'e1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000011', 'd1000000-0000-4000-8000-000000000012', 'Point personnel', true, true),
  ('d1000000-0000-4000-8000-000000000014', 'e1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', 'Point désactivé', false, false);
insert into storage.objects(bucket_id, name) values ('rapports', 'points-controle/e1000000-0000-4000-8000-000000000001/p/fiche.PDF');
insert into securionis_prive.fichiers_historiques(bucket_id, name, entreprise_id) values ('rapports', 'base-documentaire/otconst.pdf', 'e1000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into base_documentaire(id, entreprise_id, titre, source, reference, fichier_url, fichier_nom, fichier_taille) values
  ('b1000000-0000-4000-8000-000000000011', 'e1000000-0000-4000-8000-000000000001', 'OTConst', 'otconst', 'R1', 'https://x.supabase.co/storage/v1/object/public/rapports/base-documentaire/otconst.pdf', 'OTConst.pdf', 42),
  ('b1000000-0000-4000-8000-000000000012', 'e1000000-0000-4000-8000-000000000001', 'Construction Villeneuve', 'autre', null, 'https://x.supabase.co/storage/v1/object/public/rapports/base-documentaire/e1000000-0000-4000-8000-000000000001/v.pdf', 'v.pdf', 1);
insert into point_controle_doc_liens(document_id, point_controle_id) values
  ('b1000000-0000-4000-8000-000000000011', 'd1000000-0000-4000-8000-000000000003'), ('b1000000-0000-4000-8000-000000000011', 'd1000000-0000-4000-8000-000000000013');
insert into point_controle_documents(id, point_controle_id, nom, fichier_url, fichier_nom) values
  ('b1000000-0000-4000-8000-000000000021', 'd1000000-0000-4000-8000-000000000003', 'Fiche', 'https://x.supabase.co/storage/v1/object/public/rapports/points-controle/e1000000-0000-4000-8000-000000000001/p/fiche.PDF', 'fiche.pdf'),
  ('b1000000-0000-4000-8000-000000000022', 'd1000000-0000-4000-8000-000000000013', 'Privée', 'https://x.supabase.co/storage/v1/object/public/rapports/points-controle/e1000000-0000-4000-8000-000000000001/p/fiche.PDF', 'fiche.pdf');

create temporary table re_avant as select * from eq_empreinte();
\ir ../supabase/migrations/073_referentiel_depart.sql
-- Deux entreprises d'origine dans cette base : aucun modèle deviné, donc fermé.
select test_assert((select entreprise_modele is null from securionis_prive.plateforme_reglages) and not exists (select 1 from securionis_prive.documents_depart) and not inscriptions_ouvertes(), 'sans modèle : inscriptions fermées');
-- La production n'en a qu'une.
update securionis_prive.plateforme_reglages set entreprise_modele = 'e1000000-0000-4000-8000-000000000001';
\ir ../supabase/migrations/073_referentiel_depart.sql
select test_assert(not exists (select 1 from re_avant a full join eq_empreinte() b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'aucune ligne existante modifiée');
select test_assert((select array_agg(source_id order by source_id) from securionis_prive.documents_depart) =
  '{b1000000-0000-4000-8000-000000000005,b1000000-0000-4000-8000-000000000006,b1000000-0000-4000-8000-000000000011,b1000000-0000-4000-8000-000000000021}', 'documents communs seulement');

-- Un document ajouté ensuite par le modèle reste chez lui, même après rejeu.
insert into base_documentaire(id, entreprise_id, titre, fichier_url, fichier_nom) values ('b1000000-0000-4000-8000-000000000013', 'e1000000-0000-4000-8000-000000000001', 'Interne', 'base-documentaire/e1000000-0000-4000-8000-000000000001/interne.pdf', 'interne.pdf');
\ir ../supabase/migrations/073_referentiel_depart.sql
select test_assert(not exists (select 1 from securionis_prive.documents_depart where source_id = 'b1000000-0000-4000-8000-000000000013'), 'liste fermée');

-- Inscription de Paul, dont la demande attend depuis la suite précédente.
create temporary table re_modele as select * from eq_empreinte();
create temporary table re_lignes as select id, to_jsonb(p) as l from points_controle p union all select id, to_jsonb(c) from categories c union all select id, to_jsonb(t) from themes t union all select id, to_jsonb(b) from base_documentaire b;
set role service_role;
create temporary table re_res as select finaliser_inscription_entreprise(repeat('e', 64), 'a9000000-0000-4000-8000-000000000002') as id;
grant select on re_res to authenticated;
select test_assert((select id from re_res) = finaliser_inscription_entreprise(repeat('e', 64), 'a9000000-0000-4000-8000-000000000002'), 'rejeu : même entreprise');
reset role;
select test_assert((select count(*) = 1 and bool_and(p.intitule = 'Point A' and p.base_legale = 'OTConst' and p.explications = 'Plus de 2 m' and p.mots_cles = '{garde,corps}' and p.famille is not null
    and not p.is_custom and p.actif and p.created_by is null and c.entreprise_id = p.entreprise_id and t.entreprise_id = p.entreprise_id and t.categorie_id = c.id)
  from points_controle p join categories c on c.id = p.categorie_id join themes t on t.id = p.theme_id where p.entreprise_id = (select id from re_res)), 'point standard copié avec ses rattachements');
select test_assert((select count(*) from categories where entreprise_id = (select id from re_res)) = 1 and (select count(*) from themes where entreprise_id = (select id from re_res)) = 1, 'ni catégorie ni thème personnels');
select test_assert(not exists (select id, l from re_lignes except select * from (select id, to_jsonb(p) from points_controle p union all select id, to_jsonb(c) from categories c union all select id, to_jsonb(t) from themes t union all select id, to_jsonb(b) from base_documentaire b) x), 'modèle inchangé');

-- File de copie.
set role service_role;
create temporary table re_file as select * from documents_depart_manquants((select id from re_res));
select test_assert((select count(*) = 4 and bool_and(cible like '%/' || (select id from re_res) || '/%') from re_file), 'quatre fichiers, tous chez la nouvelle entreprise');
select test_assert((select source = 'base-documentaire/otconst.pdf' and cible ~ '^base-documentaire/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' from re_file where source_id = 'b1000000-0000-4000-8000-000000000011')
  and (select cible ~ '^points-controle/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' from re_file where source_id = 'b1000000-0000-4000-8000-000000000021'), 'chemins attendus');
select eq_refuse($q$select enregistrer_document_depart((select id from re_res), 'b1000000-0000-4000-8000-000000000011')$q$, 'P0002');
select test_assert(not enregistrer_document_depart((select id from re_res), 'b1000000-0000-4000-8000-000000000013') and not enregistrer_document_depart('e2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000011'), 'ni document hors liste, ni entreprise hors file');
insert into storage.objects(bucket_id, name) select 'rapports', cible from re_file where source_id in ('b1000000-0000-4000-8000-000000000011', 'b1000000-0000-4000-8000-000000000021');
select test_assert(enregistrer_document_depart((select id from re_res), 'b1000000-0000-4000-8000-000000000011') and enregistrer_document_depart((select id from re_res), 'b1000000-0000-4000-8000-000000000021')
  and not enregistrer_document_depart((select id from re_res), 'b1000000-0000-4000-8000-000000000011'), 'inscription unique');
select test_assert((select count(*) = 2 from documents_depart_manquants((select id from re_res))), 'deux restent');
reset role;
select test_assert((select b.titre = 'OTConst' and b.reference = 'R1' and b.fichier_taille = 42 and b.fichier_url = 'https://x.supabase.co/storage/v1/object/public/rapports/' || f.cible
  from base_documentaire b, re_file f where b.entreprise_id = (select id from re_res) and f.source_id = 'b1000000-0000-4000-8000-000000000011'), 'fiche du document et adresse propre');
select test_assert((select count(*) = 1 from point_controle_doc_liens l join base_documentaire b on b.id = l.document_id where b.entreprise_id = (select id from re_res))
  and (select count(*) = 1 from point_controle_documents d join points_controle p on p.id = d.point_controle_id where p.entreprise_id = (select id from re_res)), 'liens du point standard seulement');

-- Chacun sa copie : Paul modifie et supprime chez lui, sans voir ni toucher l'original.
set request.jwt.claims = '{"sub":"a9000000-0000-4000-8000-000000000002","aal":"aal1"}';
set role authenticated;
select test_assert((select count(*) = 1 from points_controle) and (select count(*) = 1 from categories) and (select count(*) = 1 from base_documentaire) and (select count(*) = 2 from storage.objects), 'Paul ne voit que sa copie');
with x as (update points_controle set explications = 'À ma façon' returning id) select test_assert(count(*) = 1, 'il modifie sa copie') from x;
with x as (update points_controle set explications = 'Vol' where id = 'd1000000-0000-4000-8000-000000000003' returning id) select test_assert(count(*) = 0, 'pas l''original') from x;
with x as (delete from base_documentaire returning id) select test_assert(count(*) = 1, 'il supprime son document') from x;
select eq_refuse($q$select * from documents_depart_manquants('e1000000-0000-4000-8000-000000000001')$q$, '42501');
reset role;
set request.jwt.claims = '';
set role service_role;
select test_assert(not enregistrer_document_depart((select id from re_res), 'b1000000-0000-4000-8000-000000000011'), 'un document supprimé ne revient pas');
reset role;
select test_assert((select explications = 'Plus de 2 m' from points_controle where id = 'd1000000-0000-4000-8000-000000000003') and exists (select 1 from base_documentaire where id = 'b1000000-0000-4000-8000-000000000011'), 'original intact');

-- Le modèle reste libre : supprimer un document le retire simplement de la file.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert((select e->>'documents_manquants' = '2' from jsonb_array_elements(plateforme_etat()->'entreprises') e where e->>'id' = (select id::text from re_res)), 'le superutilisateur voit ce qui reste');
with x as (delete from base_documentaire where id = 'b1000000-0000-4000-8000-000000000005' returning id) select test_assert(count(*) = 1, 'suppression libre chez le modèle') from x;
with x as (delete from point_controle_documents where id = 'b1000000-0000-4000-8000-000000000006' returning id) select test_assert(count(*) = 1, 'pièce de point aussi') from x;
select test_assert((select bool_and(e->>'documents_manquants' = '0') from jsonb_array_elements(plateforme_etat()->'entreprises') e), 'file vide');
reset role;
set request.jwt.claims = '';

select test_assert(not has_function_privilege(r, f, 'execute'), 'fermée à ' || r || ' : ' || f) from unnest(array['anon', 'authenticated']) r, unnest(array[
  'public.documents_depart_manquants(uuid)', 'public.enregistrer_document_depart(uuid,uuid)', 'public.finaliser_inscription_entreprise(text,uuid)', 'securionis_prive.copier_referentiel(uuid,uuid)']) f;
select 'REFERENTIEL_TESTS_OK' as resultat;
