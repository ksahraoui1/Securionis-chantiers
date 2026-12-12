-- Seulement sur la base PostgreSQL jetable, après security-db-referentiel.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test

create temporary table id_avant as select * from eq_empreinte() where nom <> 'entreprises';
create temporary table id_soc as select id, to_jsonb(e) l from entreprises e;
\ir ../supabase/migrations/074_identite_entreprise.sql
\ir ../supabase/migrations/074_identite_entreprise.sql
select test_assert(not exists (select 1 from id_avant a full join (select * from eq_empreinte() where nom <> 'entreprises') b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'aucune ligne modifiée, rejeu compris');
select test_assert(not exists (select id, l from id_soc except select id, to_jsonb(e) - 'max_ia_mois' from entreprises e) and not exists (select 1 from entreprises where max_ia_mois is not null), 'entreprises intactes, sans plafond');

create temporary table id_paul as select entreprise_id as id from profiles where id = 'a9000000-0000-4000-8000-000000000002';
grant select on id_paul to authenticated, service_role;

-- Numéros : la suite des existants pour l'une, 1 pour l'autre.
create temporary table id_max as select max(e.numero) as n from ecarts e join chantiers c on c.id = e.chantier_id where c.entreprise_id = 'e1000000-0000-4000-8000-000000000001';
grant select on id_max to authenticated;
select test_assert((select n > 0 from id_max), 'des numéros existent déjà');
insert into chantiers(id, entreprise_id, nom, adresse, nature_travaux, created_by) select 'cf000000-0000-4000-8000-000000000001', id, 'Chantier Paul', 'A', 'x', 'a9000000-0000-4000-8000-000000000002' from id_paul;
insert into chantiers(id, entreprise_id, nom, adresse, nature_travaux, created_by) values ('cf000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000001', 'Chantier A', 'A', 'x', 'a1000000-0000-4000-8000-000000000001');
set request.jwt.claims = '{"sub":"a9000000-0000-4000-8000-000000000002","aal":"aal2"}';
set role authenticated;
insert into ecarts(chantier_id, type, titre, description) select 'cf000000-0000-4000-8000-000000000001', 'ecart_plan', 'NC', 'd' from generate_series(1, 3);
-- Un numéro choisi par l'appelant est ignoré.
with x as (insert into ecarts(chantier_id, type, titre, description, numero) values ('cf000000-0000-4000-8000-000000000001', 'ecart_plan', 'NC', 'd', 999) returning numero) select test_assert(numero = 4, 'numéro imposé par la base') from x;
select test_assert((select array_agg(numero order by numero) from ecarts) = '{1,2,3,4}', 'Paul commence à 1');
select eq_refuse($q$insert into ecarts(chantier_id, type, titre, description) values ('cf000000-0000-4000-8000-000000000002', 'ecart_plan', 'Vol', 'd')$q$, '42501');
select eq_refuse($q$select * from securionis_prive.compteurs_nc$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
with x as (insert into ecarts(chantier_id, type, titre, description) values ('cf000000-0000-4000-8000-000000000002', 'ecart_plan', 'NC', 'd') returning numero) select test_assert(numero = (select n + 1 from id_max), 'la numérotation d''origine continue, sans trou dû à Paul') from x;

-- Facturation : ouverte à l'entreprise d'origine, fermée à celle de Paul.
select test_assert(facturation_autorisee(), 'facturation d''origine');
insert into clients(entreprise_id, nom) values ('e1000000-0000-4000-8000-000000000001', 'Client A');
reset role;
insert into clients(entreprise_id, nom) select id, 'Client Paul' from id_paul;
set request.jwt.claims = '{"sub":"a9000000-0000-4000-8000-000000000002","aal":"aal2"}';
set role authenticated;
select test_assert(not facturation_autorisee() and (select count(*) = 0 from clients), 'facturation fermée : rien de lisible');
select eq_refuse(format('insert into clients(entreprise_id, nom) values (%L, %L)', (select id from id_paul), 'X'), '42501');
select eq_refuse(format('insert into facturation_parametres(entreprise_id) values (%L)', (select id from id_paul)), '42501');
select eq_refuse($q$select emettre_facture('e1000000-0000-4000-8000-000000000001', 1)$q$, '42501');
select eq_refuse($q$update entreprises set max_ia_mois = null$q$, '42501');
select eq_refuse($q$update entreprises set inscrite_le = null$q$, '42501');
select eq_refuse($q$select consommer_quota_ia('a9000000-0000-4000-8000-000000000002')$q$, '42501');
reset role;

-- Plafond de l'IA.
set request.jwt.claims = '';
set role service_role;
select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', (select id from id_paul), false, 10, 20, 2);
select test_assert(consommer_quota_ia('a9000000-0000-4000-8000-000000000002') and consommer_quota_ia('a9000000-0000-4000-8000-000000000002'), 'deux demandes permises');
select test_assert(not consommer_quota_ia('a9000000-0000-4000-8000-000000000002') and not consommer_quota_ia('a9000000-0000-4000-8000-000000000002'), 'troisième refusée');
select test_assert((select bool_and(consommer_quota_ia('a1000000-0000-4000-8000-000000000001')) from generate_series(1, 5)), 'sans plafond');
select test_assert(not consommer_quota_ia(gen_random_uuid()), 'compte inconnu refusé');
reset role;
select test_assert((select compteur = 2 and extract(day from fenetre_fin at time zone 'Europe/Zurich') = 1 and fenetre_fin > now() from rate_limits where cle = 'ia-entreprise:' || (select id from id_paul)), 'compté jusqu''au premier du mois suivant');
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert((select e->>'max_ia_mois' = '2' and e->>'ia_mois' = '2' from jsonb_array_elements(plateforme_etat()->'entreprises') e where e->>'id' = (select id::text from id_paul)), 'consommation visible du superutilisateur');
reset role;
update rate_limits set fenetre_fin = now() - interval '1 second' where cle = 'ia-entreprise:' || (select id from id_paul);
set role service_role;
select test_assert(consommer_quota_ia('a9000000-0000-4000-8000-000000000002'), 'mois suivant : de nouveau permis');
reset role;
set request.jwt.claims = '';

-- Une entreprise inscrite ensuite reçoit le plafond de départ.
insert into auth.users(id, email, raw_app_meta_data) values ('af000000-0000-4000-8000-000000000003', 'zoe@example.test', '{"cree_par":"inscription"}');
update securionis_prive.plateforme_reglages set max_entreprises = 10, inscriptions_ouvertes = true;
insert into securionis_prive.inscriptions_entreprises(entreprise_nom, nom, email, jeton_hash, expire_le) values ('Zoé SA', 'Zoé Z', 'zoe@example.test', repeat('f', 64), now() + interval '1 hour');
set role service_role;
create temporary table id_zoe as select finaliser_inscription_entreprise(repeat('f', 64), 'af000000-0000-4000-8000-000000000003') as id;
reset role;
select test_assert((select max_ia_mois = 200 and max_comptes = 10 and max_emails_jour = 20 from entreprises where id = (select id from id_zoe)), 'plafonds de départ');

select test_assert(not has_function_privilege(r, f, 'execute'), 'fermée à ' || r || ' : ' || f) from unnest(array['anon', 'authenticated']) r, unnest(array[
  'public.consommer_quota_ia(uuid)', 'public.numeroter_ecart()', 'public.plateforme_modifier_entreprise(uuid,uuid,boolean,integer,integer,integer)', 'securionis_prive.facturation_admin()']) f;
select 'IDENTITE_TESTS_OK' as resultat;
