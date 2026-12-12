-- Seulement sur la base PostgreSQL jetable, après security-db-equipe.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test
-- Comme Supabase : droits de table larges avant la migration.
grant all on entreprises to anon, authenticated, service_role;
create temporary table in_avant as select * from eq_empreinte() where nom <> 'entreprises';
create temporary table in_soc as select id, nom, adresse, npa, ville, telephone, email, logo_url, created_at, updated_at from entreprises;

\ir ../supabase/migrations/072_inscription_entreprises.sql
\ir ../supabase/migrations/072_inscription_entreprises.sql
select test_assert(not exists (select 1 from in_avant a full join (select * from eq_empreinte() where nom <> 'entreprises') b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'aucune table modifiée, rejeu compris');
select test_assert(not exists (select * from in_soc except select id, nom, adresse, npa, ville, telephone, email, logo_url, created_at, updated_at from entreprises)
  and not exists (select 1 from entreprises where inscrite_le is not null or suspendue_le is not null or max_comptes is not null or max_emails_jour is not null), 'entreprises existantes intactes et sans limite');

-- Un administrateur garde ses coordonnées, sans toucher à l'état ni aux limites.
set request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
with x as (update entreprises set telephone = '000' where id = 'e2000000-0000-4000-8000-000000000001' returning id) select test_assert(count(*) = 1, 'coordonnées modifiables') from x;
with x as (update entreprises set telephone = '000' where id = 'e1000000-0000-4000-8000-000000000001' returning id) select test_assert(count(*) = 0, 'pas celles d''une autre') from x;
select eq_refuse($q$update entreprises set max_comptes = null$q$, '42501');
select eq_refuse($q$update entreprises set suspendue_le = null$q$, '42501');
select eq_refuse($q$insert into entreprises(nom) values ('X')$q$, '42501');
select eq_refuse($q$delete from entreprises$q$, '42501');
select test_assert(not est_superutilisateur(), 'un administrateur n''est pas superutilisateur');
select eq_refuse($q$select plateforme_etat()$q$, '42501');
select eq_refuse($q$select plateforme_regler('a1000000-0000-4000-8000-000000000001', true, 5)$q$, '42501');
select eq_refuse($q$select preparer_inscription_entreprise('AA','BB','c@d.test',repeat('a',64))$q$, '42501');
select eq_refuse($q$select * from securionis_prive.plateforme_administrateurs$q$, '42501');
reset role;

-- Inscription fermée par défaut.
set request.jwt.claims = '';
set role service_role;
select test_assert(not inscriptions_ouvertes() and preparer_inscription_entreprise('Nouvelle SA', 'Nadia N', 'nadia@example.test', repeat('a', 64)) = 'fermee', 'fermée à la livraison');
select eq_refuse($q$select plateforme_regler('a2000000-0000-4000-8000-000000000001', true, 5)$q$, '42501');
reset role;
insert into securionis_prive.plateforme_administrateurs(utilisateur_id) values ('a1000000-0000-4000-8000-000000000001');
set role service_role;
select plateforme_regler('a1000000-0000-4000-8000-000000000001', true, 1);
select test_assert(inscriptions_ouvertes(), 'ouverte par le superutilisateur');
select test_assert(preparer_inscription_entreprise('X SA', 'XX', 'INSPECTEUR-A2@example.test', repeat('9', 64)) = 'compte_existant', 'adresse déjà utilisée');
select test_assert(preparer_inscription_entreprise(' Nouvelle SA ', 'Nadia N', ' Nadia@Example.test', repeat('a', 64)) = 'creee', 'demande acceptée');
select test_assert(preparer_inscription_entreprise('Nouvelle SA', 'Nadia N', 'nadia@example.test', repeat('b', 64)) = 'creee', 'nouvelle demande');
select test_assert(lire_inscription_entreprise(repeat('a', 64)) is null and lire_inscription_entreprise(repeat('b', 64))->>'email' = 'nadia@example.test', 'seul le dernier lien vaut');
reset role;

-- Déclencheur de création : marqueur exigé.
begin;
insert into auth.users(id, email) values ('a9000000-0000-4000-8000-000000000009', 'pirate@example.test');
select eq_refuse('set constraints all immediate', '42501');
rollback;

insert into auth.users(id, email, raw_app_meta_data) values ('a9000000-0000-4000-8000-000000000001', 'nadia@example.test', '{"cree_par":"inscription"}');
set role service_role;
select test_assert(lire_inscription_entreprise(repeat('b', 64))->>'compte' = 'a9000000-0000-4000-8000-000000000001', 'reprise après interruption');
select eq_refuse(format('select finaliser_inscription_entreprise(%L, %L)', repeat('b', 64), 'a2000000-0000-4000-8000-000000000002'), '22023');
select eq_refuse(format('select finaliser_inscription_entreprise(%L, %L)', repeat('c', 64), 'a9000000-0000-4000-8000-000000000001'), '22023');
create temporary table in_res as select finaliser_inscription_entreprise(repeat('b', 64), 'a9000000-0000-4000-8000-000000000001') as id;
select test_assert((select id from in_res) = finaliser_inscription_entreprise(repeat('b', 64), 'a9000000-0000-4000-8000-000000000001'), 'rejeu : même entreprise');
select eq_refuse(format('select finaliser_inscription_entreprise(%L, %L)', repeat('b', 64), 'a2000000-0000-4000-8000-000000000002'), '22023');
select test_assert((select role = 'administrateur' and entreprise_id = (select id from in_res) from profiles where id = 'a9000000-0000-4000-8000-000000000001'), 'administrateur de sa seule entreprise');
select test_assert((select max_comptes = 10 and max_emails_jour = 20 and inscrite_le is not null from entreprises where id = (select id from in_res)), 'limites de départ');
select test_assert((select entreprise_id = (select id from in_res) from audit_logs where action = 'register_entreprise'), 'journal dans la nouvelle entreprise');
select test_assert(preparer_inscription_entreprise('Suivante', 'Paul', 'paul@example.test', repeat('d', 64)) = 'fermee', 'plafond atteint');
select plateforme_regler('a1000000-0000-4000-8000-000000000001', true, 2);
select test_assert(preparer_inscription_entreprise('Suivante', 'Paul', 'paul@example.test', repeat('d', 64)) = 'creee', 'plafond relevé');
select plateforme_regler('a1000000-0000-4000-8000-000000000001', false, 2);
reset role;
insert into auth.users(id, email, raw_app_meta_data) values ('a9000000-0000-4000-8000-000000000002', 'paul@example.test', '{"cree_par":"inscription"}');
set role service_role;
select eq_refuse(format('select finaliser_inscription_entreprise(%L, %L)', repeat('d', 64), 'a9000000-0000-4000-8000-000000000002'), '22023');
select test_assert((select entreprise_id is null and role = 'invité' from profiles where id = 'a9000000-0000-4000-8000-000000000002'), 'fermeture entre-temps : aucun droit');
select plateforme_regler('a1000000-0000-4000-8000-000000000001', true, 2);
reset role;
update securionis_prive.inscriptions_entreprises set expire_le = now() - interval '1 second' where jeton_hash = repeat('d', 64);
set role service_role;
select test_assert(lire_inscription_entreprise(repeat('d', 64)) is null, 'lien expiré');
select eq_refuse(format('select finaliser_inscription_entreprise(%L, %L)', repeat('d', 64), 'a9000000-0000-4000-8000-000000000002'), '22023');
select test_assert(preparer_inscription_entreprise('Suivante', 'Paul', 'paul@example.test', repeat('e', 64)) = 'creee', 'un compte inachevé peut recommencer');
reset role;

-- Le nouvel administrateur ne voit rien des autres, dans toutes les tables.
set request.jwt.claims = '{"sub":"a9000000-0000-4000-8000-000000000001","aal":"aal1"}';
set role authenticated;
do $$ declare t text; n bigint; begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' and has_table_privilege(c.oid, 'select') loop
    execute format('select count(*) from public.%I', t) into n;
    if n > (case when t in ('profiles', 'entreprises', 'audit_logs') then 1 else 0 end) then raise exception 'TEST : % lit % ligne(s) de %', 'nouvelle entreprise', n, t; end if;
  end loop;
end $$;
select test_assert((select count(*) = 0 from storage.objects) and (select nom = 'Nouvelle SA' from entreprises), 'ni fichier, ni autre entreprise');
insert into chantiers(id, adresse, nature_travaux, created_by) values ('c9000000-0000-4000-8000-000000000001', 'Chantier N', 'Essai', 'a9000000-0000-4000-8000-000000000001') returning id;
select test_assert((select count(*) = 1 from chantiers), 'il crée et voit son chantier');
reset role;

-- Quota d'emails : atomique, rien de consommé sur refus, sans limite pour les autres.
set request.jwt.claims = '';
set role service_role;
select test_assert(consommer_quota_emails('a9000000-0000-4000-8000-000000000001', 15) and not consommer_quota_emails('a9000000-0000-4000-8000-000000000001', 6)
  and consommer_quota_emails('a9000000-0000-4000-8000-000000000001', 5) and not consommer_quota_emails('a9000000-0000-4000-8000-000000000001', 1), 'quota exact');
select test_assert((select bool_and(consommer_quota_emails('a1000000-0000-4000-8000-000000000001', 100)) from generate_series(1, 5)) and not exists (select 1 from rate_limits where cle like 'emails-entreprise:e1%'), 'entreprise d''origine sans limite');
select test_assert(not consommer_quota_emails('a9000000-0000-4000-8000-000000000002', 1), 'sans entreprise : refus');

-- Plafond de comptes.
select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', (select id from in_res), false, 2, 20);
reset role;
insert into auth.users(id, email, raw_app_meta_data) values ('a9000000-0000-4000-8000-000000000003', 'c1@example.test', '{"cree_par":"admin"}'), ('a9000000-0000-4000-8000-000000000004', 'c2@example.test', '{"cree_par":"admin"}');
set role service_role;
update profiles set role = 'inspecteur', entreprise_id = (select id from in_res) where id = 'a9000000-0000-4000-8000-000000000003';
select eq_refuse($q$update profiles set role = 'inspecteur', entreprise_id = (select id from in_res) where id = 'a9000000-0000-4000-8000-000000000004'$q$, '23514');
update profiles set desactive_le = now() where id = 'a9000000-0000-4000-8000-000000000003';
update profiles set role = 'inspecteur', entreprise_id = (select id from in_res) where id = 'a9000000-0000-4000-8000-000000000004';
select eq_refuse($q$update profiles set desactive_le = null where id = 'a9000000-0000-4000-8000-000000000003'$q$, '23514');

-- Suspension.
select eq_refuse($q$select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', true, null, null)$q$, '23514');
select eq_refuse($q$select plateforme_modifier_entreprise('a2000000-0000-4000-8000-000000000001', (select id from in_res), true, 2, 20)$q$, '42501');
select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', (select id from in_res), true, 2, 20);
select test_assert(not consommer_quota_emails('a9000000-0000-4000-8000-000000000001', 1), 'suspendue : aucun envoi');
reset role;
set request.jwt.claims = '{"sub":"a9000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert(entreprise_suspendue() and not compte_desactive() and not session_mfa_valide() and user_role() is null and user_entreprise() is null and (select count(*) = 0 from chantiers) and (select count(*) = 0 from entreprises), 'suspendue : tout est fermé');
reset role;
set request.jwt.claims = '';
select test_assert((select count(*) = 1 from chantiers where id = 'c9000000-0000-4000-8000-000000000001'), 'suspension : rien n''est effacé');
set role service_role;
select plateforme_modifier_entreprise('a1000000-0000-4000-8000-000000000001', (select id from in_res), false, 2, 20);
reset role;

-- Superutilisateur : second facteur exigé, noms et nombres seulement.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal1"}';
set role authenticated;
select test_assert(not est_superutilisateur(), 'sans second facteur : refus');
select eq_refuse($q$select plateforme_etat()$q$, '42501');
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert(est_superutilisateur() and jsonb_array_length(plateforme_etat()->'entreprises') = 3, 'voit les trois entreprises');
select test_assert((select array_agg(k order by k) = array['comptes','depuis','id','inscrite','max_comptes','max_emails_jour','nom','protegee','suspendue_le'] from jsonb_object_keys(plateforme_etat()->'entreprises'->0) k), 'aucune autre information');
select test_assert(not exists (select 1 from chantiers where entreprise_id <> 'e1000000-0000-4000-8000-000000000001') and (select count(*) = 1 from entreprises), 'aucun accès aux autres entreprises');
reset role;
set request.jwt.claims = '';

select test_assert(not has_function_privilege(r, f, 'execute'), 'fermée à ' || r || ' : ' || f) from unnest(array['anon', 'authenticated']) r, unnest(array[
  'public.inscriptions_ouvertes()', 'public.preparer_inscription_entreprise(text,text,text,text)', 'public.lire_inscription_entreprise(text)', 'public.finaliser_inscription_entreprise(text,uuid)',
  'public.plateforme_regler(uuid,boolean,integer)', 'public.plateforme_modifier_entreprise(uuid,uuid,boolean,integer,integer)', 'public.consommer_quota_emails(uuid,integer)', 'public.profil_limiter_comptes()']) f;
select test_assert(not has_function_privilege('anon', f, 'execute'), 'fermée aux anonymes : ' || f) from unnest(array['public.est_superutilisateur()', 'public.plateforme_etat()', 'public.entreprise_suspendue()', 'public.session_mfa_valide()', 'public.user_role()', 'public.user_entreprise()']) f;
select 'INSCRIPTION_TESTS_OK' as resultat;
