#!/usr/bin/env bash
# Base jetable uniquement, après security-db-equipe.sql.
# Un chantier et un inspecteur créés au même instant doivent se voir.
# Usage : security-db-equipe-concurrency.sh psql -h … -U …
set -euo pipefail
sql() { "$@" -d securionis_tenant_test -v ON_ERROR_STOP=1 -qtA; }
sql "$@" <<'SQL'
insert into auth.users(id, email, raw_app_meta_data) values ('a1000000-0000-4000-8000-0000000000c1', 'concurrent@example.test', '{"cree_par":"admin"}');
SQL
sql "$@" <<'SQL' &
begin;
insert into chantiers(id, entreprise_id, adresse, nature_travaux, created_by) values ('c1000000-0000-4000-8000-0000000000c1', 'e1000000-0000-4000-8000-000000000001', 'Concurrent', 'Essai', 'a1000000-0000-4000-8000-000000000001');
select pg_sleep(2);
commit;
SQL
premier=$!
# Attendre que la première transaction tienne le verrou.
until [ "$(echo "select count(*) from pg_locks where locktype = 'advisory' and granted" | sql "$@")" -ge 1 ]; do :; done
sql "$@" <<'SQL'
set role service_role;
update profiles set role = 'inspecteur', entreprise_id = 'e1000000-0000-4000-8000-000000000001' where id = 'a1000000-0000-4000-8000-0000000000c1';
SQL
wait "$premier"
test "$(echo "select count(*) from chantier_inspecteurs where chantier_id = 'c1000000-0000-4000-8000-0000000000c1' and inspecteur_id = 'a1000000-0000-4000-8000-0000000000c1'" | sql "$@")" = 1
echo EQUIPE_CONCURRENCY_OK
