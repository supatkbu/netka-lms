#!/usr/bin/env bash
set -euo pipefail
db=$(docker ps -q --filter name=netka_reporting-db | head -n1)
mdb=$(docker ps -q --filter name=netka_moodle-db | head -n1)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dir=/home/netka/backups/nlg-two-drafts-$stamp
mkdir -m 700 "$dir"
docker exec "$db" pg_dump -U lms -d lms_reporting -Fc > "$dir/reporting.dump"
docker exec "$mdb" sh -lc 'exec mariadb-dump --single-transaction -u root -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"' > "$dir/moodle.sql"
sha256sum "$dir/reporting.dump" "$dir/moodle.sql"
rpw=$(openssl rand -hex 16)  # throwaway password for the --network none restore-test containers
pname=nlg-two-pg-restore-$stamp
mname=nlg-two-maria-restore-$stamp
cleanup() { docker rm -f "$pname" "$mname" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker run -d --name "$pname" --network none -e POSTGRES_USER=lms -e POSTGRES_PASSWORD="$rpw" -e POSTGRES_DB=lms_reporting "$(docker inspect -f '{{.Image}}' "$db")" >/dev/null
docker run -d --name "$mname" --network none -e MARIADB_ROOT_PASSWORD="$rpw" -e MARIADB_DATABASE=restore_test "$(docker inspect -f '{{.Image}}' "$mdb")" >/dev/null
for i in $(seq 1 50); do docker exec "$pname" pg_isready -U lms >/dev/null 2>&1 && docker exec "$mname" mariadb-admin -u root -p"$rpw" ping >/dev/null 2>&1 && break; sleep 1; done
docker exec -i "$pname" pg_restore -U lms -d lms_reporting --no-owner --no-privileges < "$dir/reporting.dump"
docker exec -i "$mname" mariadb -u root -p"$rpw" restore_test < "$dir/moodle.sql"
query='SELECT count(*) FROM course_meta; SELECT count(*) FROM lessons; SELECT count(*) FROM content_files; SELECT count(*) FROM quizzes;'
live=$(docker exec "$db" psql -U lms -d lms_reporting -Atc "$query")
restored=$(docker exec "$pname" psql -U lms -d lms_reporting -Atc "$query")
test "$live" = "$restored"
mlive=$(docker exec "$mdb" sh -lc 'mariadb -N -u root -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE" -e "SELECT count(*) FROM mdl_course;"')
mrestore=$(docker exec "$mname" mariadb -N -u root -p"$rpw" restore_test -e 'SELECT count(*) FROM mdl_course;')
test "$mlive" = "$mrestore"
printf 'BACKUP=%s\nREPORTING_COUNTS=%s\nMOODLE_COURSES=%s\nRESTORE_MATCH=YES\n' "$dir" "$live" "$mlive"
docker exec "$db" psql -U lms -d lms_reporting -Atc "SELECT 'NLG_PROGRAM',row_to_json(p) FROM programs p WHERE \"programId\"='NLG'; SELECT 'REFERENCE_META',row_to_json(c) FROM course_meta c WHERE \"courseId\"='130'; SELECT 'COLUMNS',table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_name IN ('content_files','quizzes','question_bank_items') ORDER BY table_name,ordinal_position;"
