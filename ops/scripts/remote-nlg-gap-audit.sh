#!/usr/bin/env bash
set -euo pipefail
rdb=$(docker ps -q --filter name=netka_reporting-db | sed -n '1p')
mdb=$(docker ps -q --filter name=netka_moodle-db | sed -n '1p')
minio=$(docker ps -q --filter name=netka_minio | sed -n '1p')
echo REPORTING_META
docker exec "$rdb" psql -U lms -d lms_reporting -At -F '|' -c "SELECT \"courseId\",COALESCE(\"titleTh\",''),COALESCE(tag,''),status::text,\"reviewStatus\"::text FROM course_meta WHERE \"courseId\"='138' OR lower(COALESCE(\"titleTh\",'')) LIKE '%version pack%' OR lower(COALESCE(\"titleTh\",'')) LIKE '%logstash%';"
echo MOODLE_COURSES
docker exec "$mdb" sh -lc 'mariadb --batch --skip-column-names -u root -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE" -e "SELECT id,shortname,fullname,visible FROM mdl_course WHERE lower(shortname) LIKE '\''%nlg%'\'' OR lower(shortname) IN ('\''es101'\'','\''nlg-vp217'\'','\''nlg241'\'') OR lower(fullname) LIKE '\''%nlg%'\'' OR lower(fullname) LIKE '\''%elastic%'\'' OR lower(fullname) LIKE '\''%logstash%'\'' ORDER BY id;"'
echo SIZE_MISMATCHES
while IFS='|' read -r cid fid expected key; do
  out=$(docker exec "$minio" mc stat --json "nkslocal/netka-content/$key" 2>/dev/null || true)
  actual=$(sed -n 's/.*"size":[[:space:]]*\([0-9][0-9]*\).*/\1/p' <<<"$out" | head -n1)
  [[ -n "$actual" && "$actual" != "$expected" ]] && printf '%s|%s|%s|%s|%s\n' "$cid" "$fid" "$expected" "$actual" "$key"
done < <(docker exec "$rdb" psql -U lms -d lms_reporting -At -F '|' -c "SELECT c.\"courseId\",f.\"contentFileId\",f.\"fileSizeBytes\",f.\"storageKey\" FROM course_meta c JOIN chapters ch ON ch.\"courseId\"=c.\"courseId\" JOIN lessons l ON l.\"chapterId\"=ch.\"chapterId\"::text JOIN content_files f ON f.\"lessonId\"=l.\"lessonId\"::text WHERE c.\"courseId\"::int IN (127,128,129,130,131,132,133,134,135,136,137,139,140,141,142,143,144,145) ORDER BY c.\"courseId\"::int,f.\"contentFileId\";")
