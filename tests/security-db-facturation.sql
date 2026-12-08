-- Seulement sur la base PostgreSQL jetable, après la suite d'isolation
-- (security-db-tenant.sql) et les suivantes. Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test
\ir ../supabase/migrations/069_facturation_mensuelle.sql
\ir ../supabase/migrations/070_facturation_date_debut.sql

create function fact_code(requete text, attendu text) returns void language plpgsql as $$ begin
  begin execute requete; exception when others then
    if sqlstate = attendu then return; end if;
    raise exception 'TEST : % attendu, % reçu (%) pour %', attendu, sqlstate, sqlerrm, requete;
  end;
  raise exception 'TEST : opération acceptée à tort %', requete;
end $$;
grant execute on function fact_code(text, text) to authenticated, service_role;

-- Visites terminées : deux en novembre et une en décembre sur le chantier A,
-- une sur le chantier B (autre entreprise). Fixture directe : la clôture réelle
-- passe par cloturer_visite, testée par sa propre suite.
set session_replication_role = replica;
insert into visites(id, chantier_id, inspecteur_id, date_visite, statut) values
 ('f1000000-0000-4000-8000-000000000691','c1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','2026-11-03','terminee'),
 ('f1000000-0000-4000-8000-000000000692','c1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','2026-11-16','terminee'),
 ('f1000000-0000-4000-8000-000000000693','c1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','2026-12-02','terminee'),
 ('f2000000-0000-4000-8000-000000000691','c2000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000002','2026-11-05','terminee');
set session_replication_role = origin;

-- Administrateur A, session MFA.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
insert into clients(id, nom, mode, tarif_unitaire) values ('a6900000-0000-4000-8000-000000000001', 'Commune A', 'forfait_par_visite', 475);
insert into clients(id, nom, mode, tarif_unitaire) values ('a6900000-0000-4000-8000-000000000002', 'Commune A bis', 'horaire', 95);
select test_assert((select entreprise_id from clients where id = 'a6900000-0000-4000-8000-000000000001') = 'e1000000-0000-4000-8000-000000000001', 'client rattaché à l''entreprise de la session');
update chantiers set client_id = 'a6900000-0000-4000-8000-000000000001', tarif_facture = 475 where id = 'c1000000-0000-4000-8000-000000000001';
select test_assert((select client_id from chantiers where id = 'c1000000-0000-4000-8000-000000000001') = 'a6900000-0000-4000-8000-000000000001', 'administrateur rattache un dossier');
-- Pas d'écriture directe des factures : procédures seulement.
select test_refuse($q$insert into factures(entreprise_id, client_id, periode, date_facture) values ('e1000000-0000-4000-8000-000000000001','a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30')$q$);

-- Période et montants.
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-15','2026-11-30',
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":1}]','[]','[]')$q$, '22023');
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"description":"x","quantite":0,"unite":"forfait","prix_unitaire":475}]','[]','[]')$q$, '22023');
-- Visite d'une autre entreprise, visite postérieure à la période, date falsifiée.
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":475}]',
  '[{"visite_id":"f2000000-0000-4000-8000-000000000691","date_source":"2026-11-05","ligne":1}]','[]')$q$, '42501');
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":475}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000693","date_source":"2026-12-02","ligne":1}]','[]')$q$, '42501');
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":475}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000691","date_source":"2026-11-04","ligne":1}]','[]')$q$, '42501');
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":475}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000691","date_source":"2026-11-03","ligne":7}]','[]')$q$, '22023');

-- Brouillon de novembre : les montants sont recalculés en base.
create temporary table t_fact(cle text primary key, valeur jsonb);
insert into t_fact select 'nov', enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"chantier_id":"c1000000-0000-4000-8000-000000000001","ligne_dates":"03 et 16.11.2026","description":"CAMAC 1 - A","quantite":2,"unite":"forfait","prix_unitaire":475,"montant":1}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000691","date_source":"2026-11-03","ligne":1},{"visite_id":"f1000000-0000-4000-8000-000000000692","date_source":"2026-11-16","ligne":1}]','[]');
select test_assert((select (valeur->>'cree')::boolean from t_fact where cle = 'nov'), 'brouillon créé');
select test_assert((select montant_total = 950 and statut = 'brouillon' and numero is null and revision = 1 from factures where id = (select (valeur->>'facture_id')::uuid from t_fact where cle = 'nov')), 'total recalculé côté serveur, pas de numéro');
-- Idempotence : un second appel rend la même facture.
select test_assert((select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30',
  '[{"description":"y","quantite":1,"unite":"forfait","prix_unitaire":10}]','[]','[]')->>'facture_id') = (select valeur->>'facture_id' from t_fact where cle = 'nov'), 'idempotence par client et période');
select test_assert((select count(*) = 1 from factures where periode = '2026-11-01' and client_id = 'a6900000-0000-4000-8000-000000000001'), 'une seule facture par client et mois');
-- Une visite déjà facturée ne figure pas dans une seconde facture.
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000002','2026-11-01','2026-11-30',
  '[{"description":"x","quantite":1,"unite":"h","prix_unitaire":95}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000691","date_source":"2026-11-03","ligne":1}]','[]')$q$, '42501');

-- Revue : CAS sur la révision et ensemble de sources inchangé.
select fact_code(format($q$select remplacer_brouillon_facture(%L, 9, null,
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":475}]', '[]')$q$, (select valeur->>'facture_id' from t_fact where cle = 'nov')), '40001');
select fact_code(format($q$select remplacer_brouillon_facture(%L, 1, null,
  '[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":475}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000691","date_source":"2026-11-03","ligne":1}]')$q$, (select valeur->>'facture_id' from t_fact where cle = 'nov')), '22023');
select remplacer_brouillon_facture((select (valeur->>'facture_id')::uuid from t_fact where cle = 'nov'), 1, null,
  '[{"chantier_id":"c1000000-0000-4000-8000-000000000001","ligne_dates":"03.11.2026","description":"CAMAC 1 - A","quantite":1,"unite":"forfait","prix_unitaire":475},{"description":"Séance","quantite":0.75,"unite":"h","prix_unitaire":95,"manuelle":true}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000691","date_source":"2026-11-03","ligne":1},{"visite_id":"f1000000-0000-4000-8000-000000000692","date_source":"2026-11-16","exclue":true}]');
select test_assert((select montant_total = 546.25 and revision = 2 and date_facture = '2026-11-30' from factures where id = (select (valeur->>'facture_id')::uuid from t_fact where cle = 'nov')), 'retouche : 475 + 71.25, révision incrémentée, date conservée');
select test_assert((select count(*) = 2 from facture_sources s join factures f on f.id = s.facture_id where f.periode = '2026-11-01'), 'la visite exclue reste rattachée (non reprise)');
-- Contenu non modifiable en direct, même d'un brouillon.
select test_refuse($q$update facture_lignes set prix_unitaire = 1$q$);

-- Émission refusée tant que les paramètres sont incomplets.
select fact_code(format($q$select emettre_facture(%L, 2)$q$, (select valeur->>'facture_id' from t_fact where cle = 'nov')), '22023');
insert into facturation_parametres(entreprise_id, emetteur_nom, iban, creancier_nom, creancier_npa, creancier_localite, prochain_numero)
values ('e1000000-0000-4000-8000-000000000001', 'Émetteur A', 'CH5800791123000889012', 'Émetteur A', '1000', 'Lausanne', 60);
select fact_code(format($q$select emettre_facture(%L, 1)$q$, (select valeur->>'facture_id' from t_fact where cle = 'nov')), '40001');
select test_assert((select emettre_facture((select (valeur->>'facture_id')::uuid from t_fact where cle = 'nov'), 2)->>'numero') = 'RE-00060', 'premier numéro émis');
select test_assert((select (emettre_facture((select (valeur->>'facture_id')::uuid from t_fact where cle = 'nov'), 2)->>'deja_emise')::boolean), 'rejeu de l''émission sans nouveau numéro');
select test_assert((select prochain_numero = 61 from facturation_parametres), 'compteur incrémenté une seule fois');
select test_assert((select snapshot->'emetteur'->>'emetteur_nom' = 'Émetteur A' and jsonb_array_length(snapshot->'lignes') = 2 from factures where numero = 'RE-00060'), 'snapshot figé à l''émission');

-- Immuabilité : facture émise, contenu, numérotation.
reset role;
select fact_code($q$update factures set montant_total = 1 where numero = 'RE-00060'$q$, '42501');
select fact_code($q$update facture_lignes set prix_unitaire = 1 where facture_id = (select id from factures where numero = 'RE-00060')$q$, '42501');
select fact_code($q$delete from factures where numero = 'RE-00060'$q$, '42501');
select fact_code($q$delete from facture_sources where facture_id = (select id from factures where numero = 'RE-00060')$q$, '42501');
set role authenticated;
select fact_code($q$update facturation_parametres set prochain_numero = 60$q$, '23514');
select fact_code(format($q$select supprimer_brouillon_facture(%L, 2)$q$, (select valeur->>'facture_id' from t_fact where cle = 'nov')), '42501');
-- Changer l'émetteur ne change pas une facture émise.
update facturation_parametres set emetteur_nom = 'Nouveau nom';
select test_assert((select snapshot->'emetteur'->>'emetteur_nom' = 'Émetteur A' from factures where numero = 'RE-00060'), 'snapshot indépendant des paramètres');

-- Numérotation continue : la facture suivante prend 61.
insert into t_fact select 'nov2', enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000002','2026-11-01','2026-11-30',
  '[{"description":"Séance","quantite":1,"unite":"h","prix_unitaire":95}]','[]','[]');
select test_assert((select emettre_facture((select (valeur->>'facture_id')::uuid from t_fact where cle = 'nov2'), 1)->>'numero') = 'RE-00061', 'numérotation continue');

-- Statuts : payée, retour, annulation avec motif, rien après.
select marquer_facture_payee((select id from factures where numero = 'RE-00061'), '2026-12-10');
select test_assert((select statut = 'payee' and payee_le = '2026-12-10' from factures where numero = 'RE-00061'), 'facture payée');
select fact_code($q$select annuler_facture((select id from factures where numero = 'RE-00061'), 'erreur')$q$, '42501');
select marquer_facture_payee((select id from factures where numero = 'RE-00061'), null);
select fact_code($q$select annuler_facture((select id from factures where numero = 'RE-00061'), '')$q$, '22023');
select annuler_facture((select id from factures where numero = 'RE-00061'), 'Facture refaite');
select test_assert((select statut = 'annulee' and numero = 'RE-00061' from factures where numero = 'RE-00061'), 'annulée, numéro conservé');
select test_assert((select count(*) = 2 from audit_logs where action in ('emettre_facture') and resource = 'factures'), 'émissions journalisées');
reset role;
select test_assert((select count(*) >= 2 from audit_logs where action = 'emettre_facture'), 'journal atomique de l''émission');
set role authenticated;

-- PDF : chemin de l'entreprise et objet présent seulement.
select fact_code($q$select attacher_pdf_facture((select id from factures where numero = 'RE-00060'), 'autre/RE-00060.pdf', repeat('a',64))$q$, '22023');
reset role;
insert into storage.objects(bucket_id, name) values ('factures', 'e1000000-0000-4000-8000-000000000001/2026/RE-00060.pdf');
set role authenticated;
select attacher_pdf_facture((select id from factures where numero = 'RE-00060'), 'e1000000-0000-4000-8000-000000000001/2026/RE-00060.pdf', repeat('a',64));
select fact_code($q$select attacher_pdf_facture((select id from factures where numero = 'RE-00060'), 'e1000000-0000-4000-8000-000000000001/2026/RE-00060.pdf', repeat('b',64))$q$, '42501');
select test_assert((select count(*) = 0 from storage.objects where bucket_id = 'factures'), 'bucket factures fermé au client direct');

-- Session sans second facteur (facteur enrôlé) : rien n'est visible ni appelable.
reset role;
insert into auth.mfa_factors values ('a1000000-0000-4000-8000-000000000001', 'verified');
set role authenticated;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal1"}';
select test_assert((select count(*) = 0 from factures) and (select count(*) = 0 from clients), 'MFA requis en lecture');
select fact_code($q$select emettre_facture(gen_random_uuid(), 0)$q$, '42501');

-- Inspecteur et invité de A : aucune lecture, aucune écriture. L'inspecteur
-- est rattaché au chantier : sans cela sa mise à jour ne toucherait aucune
-- ligne et le refus ne prouverait rien.
reset role;
insert into chantier_inspecteurs(chantier_id, inspecteur_id) values ('c1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002') on conflict do nothing;
set role authenticated;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000002","aal":"aal2"}';
select test_assert((select count(*) = 1 from chantiers where id = 'c1000000-0000-4000-8000-000000000001'), 'inspecteur voit son chantier');
select test_assert((select count(*) = 0 from factures) and (select count(*) = 0 from clients) and (select count(*) = 0 from facturation_parametres), 'inspecteur sans accès à la facturation');
select fact_code($q$update chantiers set client_id = null where id = 'c1000000-0000-4000-8000-000000000001'$q$, '42501');
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-12-01','2026-12-31','[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":1}]','[]','[]')$q$, '42501');
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000003","aal":"aal2"}';
select test_assert((select count(*) = 0 from factures), 'invité sans accès');

-- Administrateur B : rien de A, et aucun client de A sur ses dossiers.
set request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-000000000001","aal":"aal2"}';
select test_assert((select count(*) = 0 from factures) and (select count(*) = 0 from clients), 'entreprise B isolée');
select fact_code($q$select emettre_facture((select id from public.factures limit 1), 0)$q$, '42501');
select fact_code($q$update chantiers set client_id = 'a6900000-0000-4000-8000-000000000001' where id = 'c2000000-0000-4000-8000-000000000001'$q$, '42501');
select fact_code($q$select enregistrer_brouillon_facture('a6900000-0000-4000-8000-000000000001','2026-11-01','2026-11-30','[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":1}]','[]','[]')$q$, '42501');

-- Tâche planifiée : service seulement, même règles de contenu.
set request.jwt.claims = '';
select fact_code($q$select enregistrer_brouillon_facture_service('e1000000-0000-4000-8000-000000000001','a6900000-0000-4000-8000-000000000001','2026-12-01','2026-12-31','[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":1}]','[]','[]')$q$, '42501');
reset role;
set role service_role;
select test_assert((select (enregistrer_brouillon_facture_service('e1000000-0000-4000-8000-000000000001','a6900000-0000-4000-8000-000000000001','2026-12-01','2026-12-31',
  '[{"chantier_id":"c1000000-0000-4000-8000-000000000001","description":"CAMAC 1 - A","quantite":1,"unite":"forfait","prix_unitaire":475}]',
  '[{"visite_id":"f1000000-0000-4000-8000-000000000693","date_source":"2026-12-02","ligne":1}]','[]')->>'cree')::boolean), 'génération automatique de décembre');
select fact_code($q$select enregistrer_brouillon_facture_service('e2000000-0000-4000-8000-000000000001','a6900000-0000-4000-8000-000000000001','2027-01-01','2027-01-31','[{"description":"x","quantite":1,"unite":"forfait","prix_unitaire":1}]','[]','[]')$q$, '42501');
reset role;

-- Nettoyage des fixtures propres à cette suite.
select 'facturation : tous les contrôles sont passés' as resultat;
