-- Seulement sur la base PostgreSQL jetable, après security-db-facturation.sql.
-- Jamais sur Supabase.
\set ON_ERROR_STOP on
\connect securionis_tenant_test

create function eq_refuse(requete text, attendu text) returns void language plpgsql as $$ begin
  begin execute requete; exception when others then
    if sqlstate = attendu then return; end if;
    raise exception 'TEST : % attendu, % reçu (%) pour %', attendu, sqlstate, sqlerrm, requete;
  end;
  raise exception 'TEST : opération acceptée à tort %', requete;
end $$;
grant execute on function eq_refuse(text, text) to authenticated, service_role;
create function eq_liaisons(profil uuid) returns bigint language sql security definer as $$ select count(*) from public.chantier_inspecteurs where inspecteur_id = profil $$;
create function eq_chantiers(societe uuid) returns bigint language sql security definer as $$ select count(*) from public.chantiers where entreprise_id = societe $$;
grant execute on function eq_liaisons(uuid), eq_chantiers(uuid) to authenticated, service_role;

-- État comparable à la production : l'inspecteur A existe sans aucune liaison.
set session_replication_role = replica;
delete from chantier_inspecteurs where inspecteur_id = 'a1000000-0000-4000-8000-000000000002';
set session_replication_role = origin;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000002","aal":"aal1"}';
set role authenticated;
select test_assert((select count(*) = 0 from chantiers), 'avant 071 : l''inspecteur A ne voit aucun chantier');
select test_assert((select count(*) = 1 from profiles), 'avant 071 : il ne lit que son profil');
reset role;
set request.jwt.claims = '';

-- Empreinte de toutes les tables publiques, sans la nouvelle colonne.
create function eq_empreinte() returns table(nom text, n bigint, h text) language plpgsql as $$
declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' order by 1 loop
    return query execute format('select %L::text, count(*), md5(coalesce(string_agg(md5((to_jsonb(ligne_) - ''desactive_le'')::text), '''' order by md5((to_jsonb(ligne_) - ''desactive_le'')::text)), '''')) from public.%I ligne_', t, t);
  end loop;
end $$;
create temporary table eq_avant as select * from eq_empreinte();
create temporary table eq_liaisons_avant as select * from chantier_inspecteurs;

\ir ../supabase/migrations/071_acces_controleurs_entreprise.sql
create temporary table eq_apres as select * from eq_empreinte();
select test_assert(not exists (
  select 1 from eq_avant a full join eq_apres b using (nom)
  where (a.n, a.h) is distinct from (b.n, b.h) and nom <> 'chantier_inspecteurs'
), 'aucune autre table modifiée par la migration');
select test_assert(not exists (select * from eq_liaisons_avant except select * from chantier_inspecteurs), 'aucune liaison existante modifiée');
select test_assert((select count(*) from chantier_inspecteurs) > (select count(*) from eq_liaisons_avant), 'liaisons ajoutées');
-- Rejeu sans effet.
\ir ../supabase/migrations/071_acces_controleurs_entreprise.sql
select test_assert(not exists (select 1 from eq_apres a full join eq_empreinte() b using (nom) where (a.n, a.h) is distinct from (b.n, b.h)), 'rejeu sans effet');

-- Rattrapage et frontière.
select test_assert(eq_liaisons('a1000000-0000-4000-8000-000000000002') = eq_chantiers('e1000000-0000-4000-8000-000000000001'), 'inspecteur A : tous les chantiers A');
select test_assert(not exists (
  select 1 from chantier_inspecteurs ci join chantiers c on c.id = ci.chantier_id join profiles p on p.id = ci.inspecteur_id
  where p.entreprise_id is distinct from c.entreprise_id), 'aucune liaison entre entreprises');
select test_assert(eq_liaisons('a1000000-0000-4000-8000-000000000003') = 0 and eq_liaisons('a3000000-0000-4000-8000-000000000001') = 0, 'ni invité ni compte sans entreprise');

-- Nouveau contrôleur A, créé comme le fait le serveur.
insert into auth.users(id, email, raw_app_meta_data) values ('a1000000-0000-4000-8000-000000000071', 'inspecteur-a2@example.test', '{"cree_par":"admin"}');
set role service_role;
insert into profiles(id, nom, email, role, entreprise_id) values ('a1000000-0000-4000-8000-000000000071', 'Inspecteur A2', 'inspecteur-a2@example.test', 'inspecteur', 'e1000000-0000-4000-8000-000000000001')
  on conflict (id) do update set nom = excluded.nom, role = excluded.role, entreprise_id = excluded.entreprise_id;
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000071","aal":"aal1"}';
set role authenticated;
select test_assert((select count(*) from chantiers) = eq_chantiers('e1000000-0000-4000-8000-000000000001'), 'nouveau contrôleur : tous les chantiers de son entreprise');
select test_assert(not exists (select 1 from chantiers where entreprise_id <> 'e1000000-0000-4000-8000-000000000001'), 'et aucun autre');
with x as (update chantiers set ref_communale = 'A2' where id = 'c1000000-0000-4000-8000-000000000001' returning id) select test_assert(count(*) = 1, 'il modifie un chantier créé par un autre') from x;
with x as (update chantiers set ref_communale = 'volé' where id = 'c2000000-0000-4000-8000-000000000001' returning id) select test_assert(count(*) = 0, 'mais pas celui d''une autre entreprise') from x;
select test_assert((select count(*) from visites where chantier_id = 'c1000000-0000-4000-8000-000000000001') > 0, 'il voit les visites d''un collègue');
-- Il crée un chantier : toute l'équipe le reçoit, personne d'autre.
insert into chantiers(id, adresse, nature_travaux, created_by) values ('c1000000-0000-4000-8000-000000000071', 'Chantier A2', 'Essai', 'a1000000-0000-4000-8000-000000000071') returning id;
select test_assert((select count(*) from profiles) = 4 and not exists (select 1 from profiles where entreprise_id <> 'e1000000-0000-4000-8000-000000000001'), 'il lit les noms de ses seuls collègues');
-- Il ne s'accorde rien lui-même.
select test_refuse($q$insert into chantier_inspecteurs(chantier_id, inspecteur_id) values ('c2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000071')$q$);
-- Depuis la migration 023, la politique de mise à jour relit `profiles` et toute
-- écriture cliente échoue en 42P17 : fermé, et inutilisé par l'application.
select eq_refuse($q$update profiles set role = 'administrateur' where id = 'a1000000-0000-4000-8000-000000000071'$q$, '42P17');
select eq_refuse($q$update profiles set desactive_le = now() where id = 'a1000000-0000-4000-8000-000000000071'$q$, '42P17');
select eq_refuse($q$update profiles set nom = 'Usurpé' where id = 'a1000000-0000-4000-8000-000000000002'$q$, '42P17');
reset role;
set request.jwt.claims = '';
-- Le déclencheur refuse aussi hors du rôle serveur, indépendamment de la RLS.
select eq_refuse($q$update profiles set desactive_le = now() where id = 'a1000000-0000-4000-8000-000000000071'$q$, '42501');
select test_assert((select count(*) from chantier_inspecteurs where chantier_id = 'c1000000-0000-4000-8000-000000000071') = 2, 'nouveau chantier : les deux inspecteurs A');
select test_assert(eq_liaisons('a2000000-0000-4000-8000-000000000002') = eq_chantiers('e2000000-0000-4000-8000-000000000001'), 'inspecteur B inchangé');

-- Invité : son seul profil.
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000003","aal":"aal1"}';
set role authenticated;
select test_assert((select count(*) = 1 from profiles) and (select count(*) = 0 from chantiers), 'invité : toujours limité');
reset role;
set request.jwt.claims = '';

-- Désactivation : tout se ferme, rien ne disparaît.
create temporary table eq_hist as select (select count(*) from visites) v, (select count(*) from chantiers) c, (select count(*) from chantier_inspecteurs) l;
set role service_role;
update profiles set desactive_le = now() where id = 'a1000000-0000-4000-8000-000000000071';
reset role;
set request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000071","aal":"aal2"}';
set role authenticated;
select test_assert(compte_desactive() and not session_mfa_valide() and user_role() is null and user_entreprise() is null, 'compte désactivé reconnu');
select test_assert((select count(*) = 0 from chantiers) and (select count(*) = 0 from visites) and (select count(*) = 0 from profiles) and (select count(*) = 0 from storage.objects) and (select count(*) = 0 from points_controle), 'désactivé : plus aucune lecture');
select test_refuse($q$insert into chantiers(adresse, nature_travaux, created_by) values ('x', 'x', 'a1000000-0000-4000-8000-000000000071')$q$);
select test_refuse($q$select supprimer_visite_brouillon('f1000000-0000-4000-8000-000000000001')$q$);
reset role;
set request.jwt.claims = '';
select test_assert((select (select count(*) from visites) = v and (select count(*) from chantiers) = c and (select count(*) from chantier_inspecteurs) = l from eq_hist), 'désactivation : historique et liaisons conservés');
insert into chantiers(id, entreprise_id, adresse, nature_travaux, created_by) values ('c1000000-0000-4000-8000-000000000072', 'e1000000-0000-4000-8000-000000000001', 'Chantier A3', 'Essai', 'a1000000-0000-4000-8000-000000000001');
select test_assert(not exists (select 1 from chantier_inspecteurs where chantier_id = 'c1000000-0000-4000-8000-000000000072' and inspecteur_id = 'a1000000-0000-4000-8000-000000000071'), 'désactivé : pas de nouveau chantier');
set role service_role;
update profiles set desactive_le = null where id = 'a1000000-0000-4000-8000-000000000071';
reset role;
select test_assert(eq_liaisons('a1000000-0000-4000-8000-000000000071') = eq_chantiers('e1000000-0000-4000-8000-000000000001'), 'réactivation : chantiers manqués rattrapés');

-- Rétrogradation en invité puis promotion.
set role service_role;
update profiles set role = 'invité' where id = 'a1000000-0000-4000-8000-000000000071';
select test_assert(eq_liaisons('a1000000-0000-4000-8000-000000000071') = 0, 'invité : accès retirés');
update profiles set role = 'inspecteur' where id = 'a1000000-0000-4000-8000-000000000071';
select test_assert(eq_liaisons('a1000000-0000-4000-8000-000000000071') = eq_chantiers('e1000000-0000-4000-8000-000000000001'), 'promotion : accès rendus');

-- Dernier administrateur.
select eq_refuse($q$update profiles set role = 'inspecteur' where id = 'a1000000-0000-4000-8000-000000000001'$q$, '23514');
select eq_refuse($q$update profiles set desactive_le = now() where id = 'a1000000-0000-4000-8000-000000000001'$q$, '23514');
update profiles set role = 'administrateur' where id = 'a1000000-0000-4000-8000-000000000071';
update profiles set desactive_le = now() where id = 'a1000000-0000-4000-8000-000000000001';
update profiles set desactive_le = null where id = 'a1000000-0000-4000-8000-000000000001';
reset role;

-- Administrateur B : son entreprise seulement.
set request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-000000000001","aal":"aal2"}';
set role authenticated;
select test_assert(not exists (select 1 from chantiers where entreprise_id <> 'e2000000-0000-4000-8000-000000000001') and not exists (select 1 from profiles where entreprise_id <> 'e2000000-0000-4000-8000-000000000001'), 'admin B : rien de A');
reset role;
set request.jwt.claims = '';

-- Privilèges.
select test_assert(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'), 'fonction interne fermée : ' || f)
from unnest(array['public.chantier_rattacher_equipe()', 'public.profil_rattacher_chantiers()', 'securionis_prive.verrouiller_equipe(uuid)']) f;
select test_assert(not has_function_privilege('anon', 'public.compte_desactive()', 'execute'), 'compte_desactive fermée aux anonymes');
select test_assert(not has_function_privilege('anon', f, 'execute'), 'droits conservés : ' || f) from unnest(array['public.session_mfa_valide()', 'public.user_role()', 'public.user_entreprise()']) f;
select 'EQUIPE_TESTS_OK' as resultat;
