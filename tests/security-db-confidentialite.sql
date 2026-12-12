-- Seulement sur la base PostgreSQL jetable, après security-db-contrat.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test

-- Tables de GoTrue réduites aux colonnes lues par la 077.
create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, created_at timestamptz default now(), updated_at timestamptz, ip inet);
create table auth.refresh_tokens(id bigint generated always as identity, session_id uuid references auth.sessions(id) on delete cascade);
create table auth.mfa_challenges(id uuid default gen_random_uuid(), created_at timestamptz not null default now(), ip_address inet);
alter table auth.users add column if not exists created_at timestamptz default now();

create temporary table cf_avant as select * from eq_empreinte();
create temporary table cf_contrats as select count(*) n from securionis_prive.contrats;
\ir ../supabase/migrations/077_confidentialite.sql
\ir ../supabase/migrations/077_confidentialite.sql
select test_assert(not exists (select 1 from cf_avant a full join eq_empreinte() b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'aucune ligne modifiée, rejeu compris');

-- Publication : superutilisateur avec second facteur seulement.
create temporary table cf_textes as select n, '# Déclaration ' || n || repeat(' texte', 100) t from generate_series(1, 2) n;
grant select on cf_textes to authenticated, service_role;
set request.jwt.claims = '';
set role service_role;
select test_assert(not declaration_publiee() and declaration_confidentialite() is null, 'rien de publié au départ');
select eq_refuse($q$select plateforme_publier_declaration('x')$q$, '42501');
select eq_refuse($q$select * from securionis_prive.declarations$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select plateforme_publier_declaration((select t from cf_textes where n = 1))$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal1"}';
set role authenticated;
select eq_refuse($q$select plateforme_publier_declaration((select t from cf_textes where n = 1))$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select eq_refuse($q$select plateforme_publier_declaration('trop court')$q$, '23514');
select eq_refuse($q$select purger_donnees_expirees()$q$, '42501');
select test_assert(plateforme_publier_declaration((select t from cf_textes where n = 1)) = 1 and plateforme_publier_declaration((select t from cf_textes where n = 1)) = 1, 'version 1, rejeu sans doublon');
select test_assert(plateforme_publier_declaration((select t from cf_textes where n = 2)) = 2, 'version 2');
reset role;
select eq_refuse($q$update securionis_prive.declarations set texte = texte || 'x'$q$, '42501');
select eq_refuse($q$delete from securionis_prive.declarations$q$, '42501');
select test_assert((select count(*) = 2 from audit_logs where action = 'plateforme_publier_declaration'), 'deux publications journalisées');
set request.jwt.claims = '';
set role service_role;
select test_assert(declaration_publiee() and declaration_confidentialite()->>'version' = '2' and declaration_confidentialite()->>'texte' = (select t from cf_textes where n = 2), 'la dernière est en vigueur');
reset role;

-- Effacements : de part et d'autre de chaque limite.
insert into auth.sessions(id, user_id, created_at, updated_at, ip) values
  ('5e000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', now() - interval '200 days', now() - interval '91 days', '203.0.113.1'),
  ('5e000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', now() - interval '200 days', now() - interval '89 days', '203.0.113.2'),
  ('5e000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002', now() - interval '91 days', null, '203.0.113.3'),
  ('5e000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000002', now(), now(), '203.0.113.4');
insert into auth.refresh_tokens(session_id) select id from auth.sessions;
insert into auth.mfa_challenges(created_at, ip_address) values (now() - interval '91 days', '203.0.113.1'), (now() - interval '89 days', '203.0.113.1');
insert into public.rate_limits(cle, compteur, fenetre_fin) values ('cf-vieux', 1, now() - interval '25 hours'), ('cf-recent', 1, now() - interval '23 hours'), ('cf-en-cours', 1, now() + interval '20 days');
insert into securionis_prive.inscriptions_entreprises(entreprise_nom, nom, email, jeton_hash, expire_le) values
  ('Vieille', 'Vera V', 'vieille@example.test', repeat('a1', 32), now() - interval '169 hours'),
  ('Jeune', 'Jean J', 'jeune@example.test', repeat('b1', 32), now() - interval '167 hours');
-- Comptes : seul celui d'une inscription abandonnée, sans demande en cours, part.
insert into auth.users(id, email, raw_app_meta_data, created_at) values
  ('cf000000-0000-4000-8000-000000000001', 'Vieille@example.test', '{"cree_par":"inscription"}', now() - interval '9 days'),
  ('cf000000-0000-4000-8000-000000000002', 'jeune@example.test', '{"cree_par":"inscription"}', now() - interval '9 days'),
  ('cf000000-0000-4000-8000-000000000003', 'recent@example.test', '{"cree_par":"inscription"}', now() - interval '7 days'),
  ('cf000000-0000-4000-8000-000000000004', 'cree-par-admin@example.test', '{"cree_par":"admin"}', now() - interval '900 days');
-- Les comptes de toutes les entreprises deviennent anciens : aucun ne doit partir.
update auth.users set created_at = now() - interval '900 days' where id in (select id from profiles where entreprise_id is not null);
create temporary table cf_base as select * from eq_empreinte() where nom not in ('profiles', 'rate_limits');
create temporary table cf_profils as select id from profiles;
create temporary table cf_terminees as select count(*) n from securionis_prive.inscriptions_entreprises where terminee_le is not null;
create temporary table cf_quotas as select count(*) n from rate_limits where fenetre_fin < now() - interval '1 day';

set request.jwt.claims = '';
set role service_role;
create temporary table cf_bilan as select purger_donnees_expirees() b;
reset role;
select test_assert((select b->>'connexions' = '2' and b->>'codes' = '1' and b->>'demandes' = '1' and b->>'comptes' = '1' and (b->>'compteurs')::bigint = (select n from cf_quotas) from cf_bilan), 'bilan : ' || (select b::text from cf_bilan));
select test_assert((select array_agg(right(id::text, 1) order by id) = array['2', '4'] from auth.sessions) and (select count(*) = 2 from auth.refresh_tokens), 'une connexion en usage reste, quel que soit son âge');
select test_assert((select count(*) = 1 from auth.mfa_challenges), 'codes récents gardés');
select test_assert((select count(*) = 2 from rate_limits where cle like 'cf-%'), 'compteurs récents ou en cours gardés');
select test_assert((select array_agg(id) = array['cf000000-0000-4000-8000-000000000001'::uuid] from cf_profils where id not in (select id from profiles)), 'un seul compte retiré');
select test_assert((select count(*) from securionis_prive.inscriptions_entreprises where terminee_le is not null) = (select n from cf_terminees)
  and exists (select 1 from securionis_prive.inscriptions_entreprises where email = 'jeune@example.test'), 'demandes abouties et récentes gardées');
select test_assert(not exists (select 1 from cf_base a full join (select * from eq_empreinte() where nom not in ('profiles', 'rate_limits')) b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'aucune donnée d''entreprise touchée');
select test_assert((select count(*) from securionis_prive.contrats) = (select n from cf_contrats) and (select count(*) = 2 from securionis_prive.declarations), 'contrats et déclarations gardés');
set role service_role;
select test_assert(purger_donnees_expirees() = '{"codes": 0, "comptes": 0, "demandes": 0, "compteurs": 0, "connexions": 0}', 'second passage sans effet');
reset role;

select test_assert(has_function_privilege(r, p.oid, 'execute') = (case r when 'authenticated' then p.proname = 'plateforme_publier_declaration' when 'service_role' then p.proname <> 'plateforme_publier_declaration' else false end), r || ' ' || p.proname)
from unnest(array['anon', 'authenticated', 'service_role']) r, pg_proc p where p.proname in ('declaration_confidentialite', 'declaration_publiee', 'plateforme_publier_declaration', 'purger_donnees_expirees');
select test_assert(not has_table_privilege(r, 'securionis_prive.declarations', 'select, insert, update, delete, truncate'), r) from unnest(array['anon', 'authenticated', 'service_role']) r;
select 'CONFIDENTIALITE_TESTS_OK' as resultat;
