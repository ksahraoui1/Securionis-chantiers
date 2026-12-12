-- Seulement sur la base PostgreSQL jetable, après security-db-identite.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test

create temporary table de_avant as select * from eq_empreinte();
-- Corps des gardes d'immuabilité avant la 075 : seul l'ajout doit différer.
create temporary table de_gardes as select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('refuser_mutation_version_rapport', 'proteger_piece_ecart', 'proteger_cloture_visite', 'proteger_ecart_visite', 'proteger_reponse_visite');
\ir ../supabase/migrations/075_depart_entreprise.sql
\ir ../supabase/migrations/075_depart_entreprise.sql
select test_assert(not exists (select 1 from de_avant a full join eq_empreinte() b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'aucune ligne modifiée, rejeu compris');
select test_assert((select count(*) = 5 and bool_and(regexp_replace(p.prosrc, $r$begin\s+if tg_op = 'DELETE' then if current_user not in .*?end if; end if; end if;$r$, 'begin') = g.prosrc)
  from de_gardes g join pg_proc p on p.proname = g.proname and p.pronamespace = 'public'::regnamespace), 'gardes d''immuabilité inchangées, hors ajout');
select test_assert(not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not in ('phases', 'rate_limits')
  and c.relname not in (select nom from securionis_prive.perimetres())), 'toutes les tables sont couvertes');

-- Zoé : une ligne dans chaque table, y compris clôturées et immuables.
create temporary table de_zoe as select entreprise_id as id from profiles where id = 'af000000-0000-4000-8000-000000000003';
grant select on de_zoe to authenticated, service_role;
\set zoe 'af000000-0000-4000-8000-000000000003'
alter table storage.objects add column if not exists metadata jsonb;
set session_replication_role = replica;
insert into chantiers(id, entreprise_id, nom, adresse, nature_travaux, created_by) select 'ce000000-0000-4000-8000-000000000001', id, 'Chantier Zoé', 'A', 'x', :'zoe' from de_zoe;
insert into visites(id, chantier_id, inspecteur_id, date_visite, statut) values ('ce000000-0000-4000-8000-000000000002', 'ce000000-0000-4000-8000-000000000001', :'zoe', '2026-12-01', 'terminee');
insert into reponses(id, visite_id, point_controle_id, valeur) select 'ce000000-0000-4000-8000-000000000003', 'ce000000-0000-4000-8000-000000000002', p.id, 'non_conforme' from points_controle p where p.entreprise_id = (select id from de_zoe) limit 1;
insert into ecarts(id, chantier_id, reponse_id, description, numero) values ('ce000000-0000-4000-8000-000000000004', 'ce000000-0000-4000-8000-000000000001', 'ce000000-0000-4000-8000-000000000003', 'NC', 1);
insert into ecart_evenements(id, ecart_id, revision, auteur_id, auteur_nom, action, statut_avant, statut_apres, responsable, echeance, demande) values ('ce000000-0000-4000-8000-000000000005', 'ce000000-0000-4000-8000-000000000004', 1, :'zoe', 'Zoé', 'soumettre', 'ouvert', 'a_verifier', 'Zoé', '2026-12-31', '{}');
insert into ecart_suivis(ecart_id, revision, responsable, echeance, updated_at, soumission_id) values ('ce000000-0000-4000-8000-000000000004', 1, 'Zoé', '2026-12-31', now(), 'ce000000-0000-4000-8000-000000000005');
insert into ecart_pieces(id, ecart_id, auteur_id, revision_preparation, nom, mime, taille, sha256, storage_path, evenement_id) select 'ce000000-0000-4000-8000-000000000006', 'ce000000-0000-4000-8000-000000000004', :'zoe', 1, 'p.pdf', 'application/pdf', 1, repeat('a', 64), id || '/preuve.pdf', 'ce000000-0000-4000-8000-000000000005' from de_zoe;
insert into visite_archives(id, visite_id, auteur_id, mode, contenu, sha256) values ('ce000000-0000-4000-8000-000000000007', 'ce000000-0000-4000-8000-000000000002', :'zoe', 'cloture', '{}', encode(sha256('{}'), 'hex'));
insert into securionis_prive.preparations_archives(id, visite_id, auteur_id, empreinte, source, fichiers) values ('ce000000-0000-4000-8000-000000000008', 'ce000000-0000-4000-8000-000000000002', :'zoe', 'x', '{}', '[]');
insert into visite_avenants(id, visite_id, archive_id, archive_sha256, numero, precedent_id, auteur_id, auteur_nom, objet, motif, contenu, rapport_reference, storage_path, sha256, valide_le)
  select ('ce000000-0000-4000-8000-00000000009' || i)::uuid, 'ce000000-0000-4000-8000-000000000002', 'ce000000-0000-4000-8000-000000000007', repeat('a', 64), i, case when i = 2 then 'ce000000-0000-4000-8000-000000000091'::uuid end, :'zoe', 'Zoé', 'Objet', 'Motif', repeat('c', 20), 'r', 'av-' || i, repeat('a', 64), now() from generate_series(1, 2) i;
insert into rapport_versions(id, visite_id, storage_path, sha256, auteur_id, auteur_nom, motif, source, historique) values ('ce000000-0000-4000-8000-000000000010', 'ce000000-0000-4000-8000-000000000002', 'ce000000-0000-4000-8000-000000000001/v.pdf', repeat('a', 64), :'zoe', 'Zoé', 'Première version', '{}', false);
insert into documents(id, chantier_id, nom, categorie, fichier_url, fichier_nom, uploaded_by) select ('ce000000-0000-4000-8000-00000000002' || i)::uuid, 'ce000000-0000-4000-8000-000000000001', 'Plan', 'plan', 'x', 'p.pdf', :'zoe' from generate_series(1, 2) i;
insert into comparaisons(id, chantier_id, document_pe_id, document_exe_id, page_pe, page_exe, created_by) values ('ce000000-0000-4000-8000-000000000031', 'ce000000-0000-4000-8000-000000000001', 'ce000000-0000-4000-8000-000000000021', 'ce000000-0000-4000-8000-000000000022', 1, 1, :'zoe');
insert into comparaison_annotations(id, comparaison_id, type, x, y, width, height, color, created_by) values ('ce000000-0000-4000-8000-000000000032', 'ce000000-0000-4000-8000-000000000031', 'rect', 0, 0, 1, 1, 'red', :'zoe');
insert into comparaison_nc_links(annotation_id, nc_id) values ('ce000000-0000-4000-8000-000000000032', 'ce000000-0000-4000-8000-000000000004');
insert into destinataires(chantier_id, nom, email) values ('ce000000-0000-4000-8000-000000000001', 'D', 'd@example.test');
insert into chantier_inspecteurs(chantier_id, inspecteur_id) values ('ce000000-0000-4000-8000-000000000001', :'zoe');
insert into base_documentaire(id, entreprise_id, titre, fichier_url, fichier_nom) select 'ce000000-0000-4000-8000-000000000041', id, 'Doc', 'x', 'x.pdf' from de_zoe;
insert into point_controle_documents(point_controle_id, nom, fichier_url, fichier_nom) select p.id, 'F', 'x', 'x.pdf' from points_controle p where p.entreprise_id = (select id from de_zoe) limit 1;
insert into point_controle_doc_liens(document_id, point_controle_id) select 'ce000000-0000-4000-8000-000000000041', p.id from points_controle p where p.entreprise_id = (select id from de_zoe) limit 1;
insert into rate_limits(cle, compteur, fenetre_fin) select 'ia-entreprise:' || id, 1, now() from de_zoe union all select 'export:' || :'zoe', 1, now() on conflict do nothing;
insert into storage.objects(bucket_id, name, metadata) select b, n, '{"size":7}' from de_zoe, lateral (values ('rapports', 'ce000000-0000-4000-8000-000000000001/v.pdf'), ('rapports', 'chantiers/ce000000-0000-4000-8000-000000000001/docs/p.pdf'),
  ('visite-photos', 'ce000000-0000-4000-8000-000000000001/v/p.jpg'), ('ecart-preuves', id || '/preuve.pdf'), ('rapports', 'logos/' || id || '/l.png')) x(b, n);
-- Témoin d'immuabilité chez une autre entreprise.
insert into visite_archives(id, visite_id, auteur_id, mode, contenu, sha256) select gen_random_uuid(), v.id, 'a1000000-0000-4000-8000-000000000001', 'cloture', '{}', encode(sha256('{}'), 'hex')
  from visites v join chantiers c on c.id = v.chantier_id where c.entreprise_id = 'e1000000-0000-4000-8000-000000000001' on conflict do nothing;
set session_replication_role = origin;
select test_assert((select string_agg(nom, ',' order by nom) = 'clients,entreprises,facturation_executions,facturation_parametres,facture_lignes,facture_sources,factures,prestations,push_subscriptions,subscriptions' from (
  select p.nom from securionis_prive.perimetres() p where p.nom = 'entreprises' or (xpath('/row/n/text()', query_to_xml(format('select count(*) n from public.%I where %s', p.nom, replace(p.condition, '$1', quote_literal((select id from de_zoe)) || '::uuid')), false, true, '')))[1]::text = '0') x),
  'jeu d''essai : toutes les tables ouvertes à une entreprise inscrite sont remplies');

select test_assert(exists (select 1 from visite_archives where visite_id <> 'ce000000-0000-4000-8000-000000000002'), 'témoin présent');

-- Tout ce qui n'est pas à Zoé, ligne à ligne, pour la comparaison finale.
create function de_autres(zoe uuid) returns table(nom text, n bigint, h text) language plpgsql as $$
declare p record; begin
  for p in select * from securionis_prive.perimetres() loop
    return query execute format('select %L::text, count(*), md5(coalesce(string_agg(to_jsonb(t)::text, ''|'' order by to_jsonb(t)::text), '''')) from public.%I t where (%s) is not true', p.nom, p.nom, p.condition) using zoe;
  end loop;
end $$;
create temporary table de_autres_avant as select * from de_autres((select id from de_zoe)) where nom <> 'audit_logs';
create temporary table de_fichiers_avant as select bucket_id, name from storage.objects o where not exists (select 1 from securionis_prive.fichiers_entreprise((select id from de_zoe)) f where (f.bucket_id, f.name) = (o.bucket_id, o.name));

-- Qui peut demander, et pour qui.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert(est_superutilisateur() and not depart_possible() and etat_depart() is null, 'entreprise d''origine : aucun départ possible');
select eq_refuse($q$select demander_depart((select nom from entreprises))$q$, '23514');
select eq_refuse($q$select plateforme_enregistrer_depart('e1000000-0000-4000-8000-000000000001', (select nom from entreprises))$q$, '23514');
select eq_refuse($q$select annuler_depart()$q$, 'P0002');
reset role;
-- Entreprise modèle : exclue même si elle était inscrite.
update securionis_prive.plateforme_reglages set entreprise_modele = (select id from de_zoe) where unique_ligne;
select test_assert(not securionis_prive.depart_autorise((select id from de_zoe)), 'modèle exclu');
update securionis_prive.plateforme_reglages set entreprise_modele = 'e1000000-0000-4000-8000-000000000001' where unique_ligne;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000002","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select demander_depart('x')$q$, '42501');
select eq_refuse($q$select exporter_table('chantiers')$q$, '42501');
select eq_refuse($q$select exporter_fichiers()$q$, '42501');
select eq_refuse($q$select plateforme_departs()$q$, '42501');
select eq_refuse($q$select plateforme_enregistrer_depart((select id from de_zoe), 'Zoé SA')$q$, '42501');
reset role;

-- Export : sa seule entreprise.
set request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000003","aal":"aal1"}';
set role authenticated;
select test_assert(jsonb_array_length(exporter_table('chantiers')) = 1 and jsonb_array_length(exporter_table('reponses')) = 1 and jsonb_array_length(exporter_table('visite_avenants')) = 2, 'export de ses lignes');
select test_assert((select bool_and(jsonb_array_length(exporter_table(t)) = 1) from unnest('{visites,ecarts,ecart_pieces,ecart_suivis,visite_archives,rapport_versions,comparaisons,profiles,entreprises}'::text[]) t), 'une ligne par table');
select test_assert(not (exporter_table('points_controle')->0 ? 'search_vector') and jsonb_array_length(exporter_table('points_controle')) = (select count(*) from points_controle), 'points exportés');
select test_assert((select count(*) = 5 and bool_and((f->>'taille')::int = 7) from jsonb_array_elements(exporter_fichiers()) f), 'ses cinq fichiers, quatre emplacements');
select eq_refuse(format('select exporter_table(%L)', t), '22023') from unnest('{rate_limits,push_subscriptions,inconnue,"chantiers; select 1"}'::text[]) t;

-- Annonce du départ.
select test_assert(depart_possible() and etat_depart() is null, 'départ possible');
select eq_refuse($q$select demander_depart('Autre nom')$q$, '22023');
select demander_depart(' Zoé SA ');
create temporary table de_etat as select etat_depart() as e;
select demander_depart('Zoé SA');
select test_assert((select e = etat_depart() from de_etat), 'seconde demande : même date');
select test_assert((etat_depart()->>'destruction_le')::timestamptz between now() + interval '88 days' and now() + interval '93 days' and etat_depart()->>'avertie_le' is null, 'trois mois');

-- Lecture seule pour l'entreprise et pour le serveur ; lecture et export intacts.
select test_assert((select count(*) = 1 from visites) and jsonb_array_length(exporter_table('chantiers')) = 1, 'lecture conservée');
select eq_refuse($q$insert into chantiers(entreprise_id, nom, adresse, nature_travaux, created_by) select id, 'N', 'A', 'x', 'af000000-0000-4000-8000-000000000003' from de_zoe$q$, '42501');
select eq_refuse($q$update chantiers set nom = 'N'$q$, '42501');
select eq_refuse($q$insert into destinataires(chantier_id, nom, email) values ('ce000000-0000-4000-8000-000000000001', 'E', 'e@example.test')$q$, '42501');
select eq_refuse($q$update entreprises set nom = 'N'$q$, '42501');
select eq_refuse($q$insert into storage.objects(bucket_id, name) values ('visite-photos', 'ce000000-0000-4000-8000-000000000001/v/neuf.jpg')$q$, '42501');
with x as (delete from storage.objects where name like 'ce000000%' returning 1) select test_assert(count(*) = 0, 'aucun fichier supprimable') from x;
select eq_refuse($q$select detruire_entreprise((select id from de_zoe))$q$, '42501');
select eq_refuse($q$select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé SA')$q$, '42501');
select eq_refuse($q$select depart_notifie((select id from de_zoe), 'avertissement')$q$, '42501');
select eq_refuse($q$select * from securionis_prive.departs_entreprises$q$, '42501');
reset role;
set role service_role;
select eq_refuse(format('update %I set %s', t, c), '42501') from (values
  ('chantiers', 'nom = nom where id = ''ce000000-0000-4000-8000-000000000001'''), ('points_controle', 'intitule = intitule where entreprise_id = (select id from de_zoe)'),
  ('ecarts', 'updated_at = now() where id = ''ce000000-0000-4000-8000-000000000004'''), ('visites', 'email_envoye = true where id = ''ce000000-0000-4000-8000-000000000002'''),
  ('profiles', 'nom = nom where id = ''af000000-0000-4000-8000-000000000003'''), ('comparaison_annotations', 'x = 1 where id = ''ce000000-0000-4000-8000-000000000032''')) x(t, c);
insert into audit_logs(user_id, action, resource) values ('af000000-0000-4000-8000-000000000003', 'export_entreprise', 'entreprises');
-- Les autres entreprises écrivent normalement.
update chantiers set nom = nom where entreprise_id = 'e1000000-0000-4000-8000-000000000001';
select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', (select id from de_zoe), true, 10, 20, 200);
select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', (select id from de_zoe), false, 10, 20, 200);
select eq_refuse($q$select detruire_entreprise((select id from de_zoe))$q$, '23514');
select eq_refuse($q$select detruire_entreprise('e1000000-0000-4000-8000-000000000001')$q$, '23514');
select test_assert((select string_agg(n->>'type', ',') = 'annonce,proprietaire_informe' and bool_and(jsonb_array_length(n->'adresses') = 1) from jsonb_array_elements(departs_a_notifier()) n), 'annonce à l''entreprise et au propriétaire');
select test_assert((select n->'adresses' = '["zoe@example.test"]' from jsonb_array_elements(departs_a_notifier()) n where n->>'type' = 'annonce'), 'bonne adresse');
select depart_notifie((select id from de_zoe), t) from unnest('{annonce,proprietaire_informe}'::text[]) t;
select test_assert(departs_a_notifier() = '[]', 'rien avant les quinze derniers jours');
reset role;

-- Annulation, puis nouvelle demande.
set request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000003","aal":"aal1"}';
set role authenticated;
select annuler_depart();
update chantiers set nom = nom;
select test_assert(etat_depart() is null, 'annulé : écritures rétablies');
select demander_depart('Zoé SA');
reset role;

-- Trop tôt, même pour le superutilisateur.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé SA')$q$, '23514');
reset role;
-- Trois mois passés sans avertissement : toujours impossible.
update securionis_prive.departs_entreprises set annoncee_le = now(), proprietaire_informe_le = now(), prevue_le = now() - interval '1 day';
set role authenticated;
select eq_refuse($q$select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé SA')$q$, '23514');
reset role;
set role service_role;
select test_assert((select count(*) = 1 and min(n->>'type') = 'avertissement' and min(n->>'le')::timestamptz > now() + interval '14 days' from jsonb_array_elements(departs_a_notifier()) n), 'avertissement dû, date repoussée de quinze jours');
select depart_notifie((select id from de_zoe), 'avertissement');
reset role;
set role authenticated;
select eq_refuse($q$select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé SA')$q$, '23514');
reset role;
update securionis_prive.departs_entreprises set avertie_le = now() - interval '15 days 1 minute';
set role service_role;
select test_assert((select string_agg(n->>'type', ',') = 'proprietaire_sollicite' from jsonb_array_elements(departs_a_notifier()) n), 'le propriétaire est sollicité');
select eq_refuse($q$select detruire_entreprise((select id from de_zoe))$q$, '23514');
reset role;
-- Sans second facteur, pas de confirmation.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal1"}';
set role authenticated;
select eq_refuse($q$select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé SA')$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé')$q$, '22023');
select plateforme_confirmer_destruction((select id from de_zoe), 'Zoé SA');
select eq_refuse($q$select plateforme_annuler_depart((select id from de_zoe))$q$, 'P0002');
reset role;

-- Une table ajoutée sans être couverte, ou des factures : rien n'est détruit.
create table de_inconnue(id int);
set role service_role;
select eq_refuse($q$select detruire_entreprise((select id from de_zoe))$q$, '55000');
reset role;
drop table de_inconnue;
set session_replication_role = replica;
insert into clients(id, entreprise_id, nom) select 'ce000000-0000-4000-8000-000000000051', id, 'C' from de_zoe;
insert into factures(id, entreprise_id, client_id, periode, date_facture) select 'ce000000-0000-4000-8000-000000000052', id, 'ce000000-0000-4000-8000-000000000051', '2026-11-01', '2026-12-01' from de_zoe;
set session_replication_role = origin;
set role service_role;
select eq_refuse($q$select detruire_entreprise((select id from de_zoe))$q$, '23514');
reset role;
set session_replication_role = replica;
delete from factures where id = 'ce000000-0000-4000-8000-000000000052';
delete from clients where id = 'ce000000-0000-4000-8000-000000000051';
set session_replication_role = origin;
-- L'immuabilité tient toujours, y compris pour le propriétaire de la base.
select eq_refuse($q$delete from visite_archives where id = 'ce000000-0000-4000-8000-000000000007'$q$, '42501');
select eq_refuse($q$delete from visite_archives where visite_id in (select id from visites where chantier_id <> 'ce000000-0000-4000-8000-000000000001')$q$, '42501');

set role service_role;
create temporary table de_res as select detruire_entreprise((select id from de_zoe)) as r;
select test_assert((select r->'adresses' = '["zoe@example.test"]' and r->>'nom' = 'Zoé SA' from de_res), 'adresses rendues pour l''email final');
select test_assert(detruire_entreprise((select id from de_zoe))->'adresses' = '[]', 'rejeu sans effet');
select test_assert(jsonb_array_length(fichiers_a_detruire(1000)) = 5 and jsonb_array_length(fichiers_a_detruire(2)) = 2, 'cinq fichiers à retirer');
reset role;
select test_assert(not exists (select 1 from entreprises where id = (select id from de_zoe)) and not exists (select 1 from auth.users where id = :'zoe'), 'entreprise et compte supprimés');
-- Plus aucune mention de l'entreprise, de son compte ou de son chantier, hors registre et journal du superutilisateur.
create function de_traces(motif text) returns table(t text, n text) language sql as $$
  select c.oid::regclass::text, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %s x where to_jsonb(x)::text ~* %L', c.oid::regclass, motif), false, true, '')))[1]::text
  from pg_class c where c.relnamespace in ('public'::regnamespace, 'securionis_prive'::regnamespace, 'auth'::regnamespace) and c.relkind = 'r' $$;
select test_assert((select string_agg(t || '=' || n, ',' order by t) like 'audit_logs=%,securionis_prive.departs_entreprises=1,securionis_prive.fichiers_a_detruire=5' from de_traces((select id::text from de_zoe) || '|ce000000-0000|zoe@example|' || :'zoe') where n <> '0'),
  (select string_agg(t || '=' || n, ',' order by t) from de_traces((select id::text from de_zoe) || '|ce000000-0000|zoe@example|' || :'zoe') where n <> '0'));
select test_assert(not exists (select 1 from audit_logs where to_jsonb(audit_logs)::text ~ ((select id::text from de_zoe) || '|' || :'zoe') and (user_id <> 'a1000000-0000-4000-8000-000000000001' or resource <> 'entreprises')), 'journal : seulement les décisions du superutilisateur');
select test_assert(not exists (select 1 from de_autres_avant a full join (select * from de_autres((select id from de_zoe)) where nom <> 'audit_logs') b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'autres entreprises identiques, ligne à ligne');
select test_assert(not exists (select * from de_fichiers_avant except select bucket_id, name from storage.objects) and not exists (select 1 from de_fichiers_avant a join securionis_prive.fichiers_a_detruire f using (bucket_id, name)), 'aucun fichier d''une autre entreprise dans la file');
select test_assert((select bilan->>'fichiers' = '5' and bilan->>'visites' = '1' and bilan->>'comptes' = '1' and execution is null and demande_par is null and detruite_le is not null from securionis_prive.departs_entreprises), 'bilan conservé');
-- Garde refermée après la transaction.
select eq_refuse($q$delete from visite_archives where visite_id in (select id from visites)$q$, '42501');
-- Le stockage confirme la suppression : la file se vide.
delete from storage.objects o using securionis_prive.fichiers_a_detruire f where (f.bucket_id, f.name) = (o.bucket_id, o.name);
set role service_role;
select test_assert(fichiers_a_detruire(1000) = '[]', 'file vide');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert((select d->>'nom' = 'Zoé SA' and d->>'fichiers_restants' = '0' and d->>'detruite_le' is not null from jsonb_array_elements(plateforme_departs()) d), 'registre visible du superutilisateur');
reset role;
set request.jwt.claims = '';

select test_assert(has_function_privilege(r, p.oid, 'execute') = (case when r = 'authenticated' then p.proname in ('etat_depart', 'depart_possible', 'exporter_table', 'exporter_fichiers', 'demander_depart', 'annuler_depart', 'plateforme_departs', 'plateforme_enregistrer_depart', 'plateforme_annuler_depart', 'plateforme_confirmer_destruction') else false end), r || ' ' || p.proname)
from unnest(array['anon', 'authenticated']) r, pg_proc p where p.proname in ('etat_depart', 'depart_possible', 'exporter_table', 'exporter_fichiers', 'demander_depart', 'annuler_depart', 'plateforme_departs', 'plateforme_enregistrer_depart', 'plateforme_annuler_depart', 'plateforme_confirmer_destruction',
  'departs_a_notifier', 'depart_notifie', 'detruire_entreprise', 'fichiers_a_detruire', 'refuser_ecriture_depart', 'perimetres', 'fichiers_entreprise', 'depart_autorise', 'en_destruction', 'enregistrer_depart', 'retirer_depart', 'administrateur_de', 'destruction_possible_le');
select 'DEPART_TESTS_OK' as resultat;
