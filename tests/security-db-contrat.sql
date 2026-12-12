-- Seulement sur la base PostgreSQL jetable, après security-db-depart.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test

create temporary table co_avant as select * from eq_empreinte();
create temporary table co_prive as select (select jsonb_agg(to_jsonb(d) order by entreprise_id) from securionis_prive.departs_entreprises d) d, (select to_jsonb(r) from securionis_prive.plateforme_reglages r) r;
\ir ../supabase/migrations/076_contrat_inscription.sql
\ir ../supabase/migrations/076_contrat_inscription.sql
select test_assert(not exists (select 1 from co_avant a full join eq_empreinte() b using (nom) where (a.n, a.h) is distinct from (b.n, b.h))
  and (select r from co_prive) = (select to_jsonb(r) from securionis_prive.plateforme_reglages r)
  and (select d from co_prive) = (select jsonb_agg(to_jsonb(d) - 'contrat_version' - 'contrat_accepte_le' order by entreprise_id) from securionis_prive.departs_entreprises d), 'aucune ligne modifiée, rejeu compris');
select test_assert(to_regprocedure('public.finaliser_inscription_entreprise(text,uuid)') is null, 'plus d''inscription sans acceptation');

\set sup '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}'
create temporary table co_pdf as select n, encode(convert_to('%PDF-1.7 contrat ' || n || repeat('x', 200), 'UTF8'), 'base64') as b64, encode(sha256(convert_to('%PDF-1.7 contrat ' || n || repeat('x', 200), 'UTF8')), 'hex') as h from generate_series(1, 3) n;
grant select on co_pdf to authenticated, service_role;

-- Le réglage resté ouvert ne suffit pas sans contrat.
update securionis_prive.plateforme_reglages set inscriptions_ouvertes = true, max_entreprises = 10;
set request.jwt.claims = '';
set role service_role;
select test_assert(not inscriptions_ouvertes() and preparer_inscription_entreprise('Yann SA', 'Yann Y', 'yann@example.test', repeat('7', 64)) = 'fermee', 'fermée sans contrat publié');
select plateforme_regler('a1000000-0000-4000-8000-000000000001', false, 10);
select eq_refuse($q$select plateforme_regler('a1000000-0000-4000-8000-000000000001', true, 10)$q$, '23514');
select eq_refuse($q$select plateforme_publier_contrat((select b64 from co_pdf where n = 1))$q$, '42501');
reset role;

-- Publication : superutilisateur avec second facteur, PDF seulement.
set request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select plateforme_publier_contrat((select b64 from co_pdf where n = 1))$q$, '42501');
select eq_refuse($q$select * from securionis_prive.contrats$q$, '42501');
select test_assert(mon_contrat() is null, 'aucun contrat pour une entreprise d''origine');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal1"}';
set role authenticated;
select eq_refuse($q$select plateforme_publier_contrat((select b64 from co_pdf where n = 1))$q$, '42501');
reset role;
set request.jwt.claims = :'sup';
set role authenticated;
select eq_refuse($q$select plateforme_publier_contrat(encode(convert_to('<html>' || repeat('x', 200), 'UTF8'), 'base64'))$q$, '23514');
select test_assert(plateforme_etat()->'contrat' = 'null', 'aucun contrat');
select test_assert(plateforme_publier_contrat((select b64 from co_pdf where n = 1)) = 1 and plateforme_publier_contrat((select b64 from co_pdf where n = 1)) = 1, 'version 1, rejeu sans doublon');
select test_assert(plateforme_etat()->'contrat'->>'empreinte' = (select h from co_pdf where n = 1), 'visible sur la plateforme');
reset role;
select eq_refuse($q$update securionis_prive.contrats set publie_le = now()$q$, '42501');
select eq_refuse($q$delete from securionis_prive.contrats$q$, '42501');

-- Inscription : seule la version en vigueur convient.
insert into auth.users(id, email, raw_app_meta_data) values ('ad000000-0000-4000-8000-000000000001', 'yann@example.test', '{"cree_par":"inscription"}');
set request.jwt.claims = '';
set role service_role;
select plateforme_regler('a1000000-0000-4000-8000-000000000001', true, 10);
select test_assert(preparer_inscription_entreprise('Yann SA', 'Yann Y', 'yann@example.test', repeat('7', 64)) = 'creee', 'demande acceptée');
select test_assert(lire_inscription_entreprise(repeat('7', 64))->'contrat'->>'version' = '1', 'lien avec le contrat en vigueur');
select test_assert(decode(lire_contrat((select h from co_pdf where n = 1))->>'fichier', 'base64') = decode((select b64 from co_pdf where n = 1), 'base64') and lire_contrat(repeat('0', 64)) is null, 'fichier rendu à l''octet près');
select test_assert((lire_contrat((select h from co_pdf where n = 1))->>'fichier') !~ '\s', 'base64 sans retour à la ligne');
reset role;
set request.jwt.claims = :'sup';
set role authenticated;
select test_assert(plateforme_publier_contrat((select b64 from co_pdf where n = 2)) = 2, 'version 2');
select eq_refuse($q$select plateforme_publier_contrat((select b64 from co_pdf where n = 1))$q$, '23505');
reset role;
set request.jwt.claims = '';
set role service_role;
select eq_refuse(format('select finaliser_inscription_entreprise(%L, %L, %L)', repeat('7', 64), 'ad000000-0000-4000-8000-000000000001', x), '22023') from (select h from co_pdf where n = 1 union all select null union all select '') t(x);
select test_assert((select entreprise_id is null from profiles where id = 'ad000000-0000-4000-8000-000000000001'), 'refus : aucun droit');
create temporary table co_yann as select finaliser_inscription_entreprise(repeat('7', 64), 'ad000000-0000-4000-8000-000000000001', (select h from co_pdf where n = 2)) as id;
grant select on co_yann to authenticated;
select test_assert((select id from co_yann) = finaliser_inscription_entreprise(repeat('7', 64), 'ad000000-0000-4000-8000-000000000001', null), 'rejeu : même entreprise');
reset role;
select test_assert((select count(*) = 1 and bool_and(version = 2 and nom = 'Yann Y' and email = 'yann@example.test' and utilisateur_id = 'ad000000-0000-4000-8000-000000000001') from securionis_prive.contrats_acceptations where entreprise_id = (select id from co_yann)), 'acceptation enregistrée une fois');
select test_assert((select details->>'contrat_version' = '2' and details->>'contrat_empreinte' = (select h from co_pdf where n = 2) from audit_logs where action = 'register_entreprise' and user_id = 'ad000000-0000-4000-8000-000000000001'), 'et journalisée');
select eq_refuse($q$update securionis_prive.contrats_acceptations set version = 1$q$, '42501');
select eq_refuse($q$delete from securionis_prive.contrats_acceptations$q$, '42501');

-- Chaque administrateur lit son acceptation, un contrôleur non.
set request.jwt.claims = '{"sub":"ad000000-0000-4000-8000-000000000001","aal":"aal1"}';
set role authenticated;
select test_assert(mon_contrat()->>'version' = '2' and mon_contrat()->>'nom' = 'Yann Y', 'son contrat');
select eq_refuse($q$select lire_contrat(repeat('0', 64))$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-000000000002","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select mon_contrat()$q$, '42501');
reset role;
set request.jwt.claims = :'sup';
set role authenticated;
select test_assert(plateforme_publier_contrat((select b64 from co_pdf where n = 3)) = 3, 'version 3');
select test_assert((select e->>'contrat_version' = '2' from jsonb_array_elements(plateforme_etat()->'entreprises') e where e->>'id' = (select id::text from co_yann)), 'la version acceptée ne change pas');

-- Destruction : l'acceptation part avec l'entreprise, le registre garde version et date.
select plateforme_enregistrer_depart((select id from co_yann), 'Yann SA');
reset role;
update securionis_prive.departs_entreprises set prevue_le = now() - interval '1 day', avertie_le = now() - interval '16 days' where entreprise_id = (select id from co_yann);
set role authenticated;
select plateforme_confirmer_destruction((select id from co_yann), 'Yann SA');
reset role;
set request.jwt.claims = '';
set role service_role;
select detruire_entreprise((select id from co_yann));
reset role;
select test_assert(not exists (select 1 from securionis_prive.contrats_acceptations where entreprise_id = (select id from co_yann)) and (select count(*) = 3 from securionis_prive.contrats), 'acceptation emportée, contrats gardés');
select test_assert((select contrat_version = 2 and contrat_accepte_le is not null and detruite_le is not null and to_jsonb(d)::text !~* 'yann@|Yann Y' from securionis_prive.departs_entreprises d where entreprise_id = (select id from co_yann)), 'preuve sans nom de personne');

select test_assert(has_function_privilege(r, p.oid, 'execute') = (case r when 'authenticated' then p.proname in ('mon_contrat', 'plateforme_publier_contrat') when 'service_role' then p.proname in ('lire_contrat', 'finaliser_inscription_entreprise') else false end), r || ' ' || p.proname)
from unnest(array['anon', 'authenticated', 'service_role']) r, pg_proc p where p.proname in ('mon_contrat', 'plateforme_publier_contrat', 'lire_contrat', 'finaliser_inscription_entreprise', 'contrat_en_vigueur', 'contrat_immuable');
select test_assert(not has_table_privilege(r, t, 'select, insert, update, delete, truncate'), r || ' ' || t) from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['securionis_prive.contrats', 'securionis_prive.contrats_acceptations']) t;
select 'CONTRAT_TESTS_OK' as resultat;
