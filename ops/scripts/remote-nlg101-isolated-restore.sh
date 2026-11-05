#!/usr/bin/env bash
set -euo pipefail
src=/tmp/nlg101-course127-before-20261104T040137Z.dump
backup_dir="$HOME/backups/nlg101-course127-20261104"
dest="$backup_dir/reporting-before.dump"
name=nlg101-restore-20261104
db_live="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
pg_image="$(docker inspect -f '{{.Image}}' "$db_live")"
mkdir -p "$backup_dir"
install -m 600 "$src" "$dest"
sha256sum "$dest" > "$backup_dir/reporting-before.dump.sha256"
docker rm -f "$name" >/dev/null 2>&1 || true
rpw=$(openssl rand -hex 16)  # throwaway password for the --network none restore-test container
docker run -d --name "$name" --network none \
  -e POSTGRES_USER=lms -e POSTGRES_PASSWORD="$rpw" \
  -e POSTGRES_DB=lms_reporting "$pg_image" >/dev/null
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
for _ in $(seq 1 30); do
  if docker exec "$name" pg_isready -U lms -d lms_reporting >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$name" pg_isready -U lms -d lms_reporting >/dev/null
docker cp "$dest" "$name:/tmp/reporting-before.dump" >/dev/null
docker exec "$name" pg_restore -U lms -d lms_reporting --no-owner --no-privileges /tmp/reporting-before.dump
echo '=== RESTORED_TARGET_COUNTS ==='
docker exec "$name" psql -U lms -d lms_reporting -P pager=off -F '|' -Atc "SELECT (SELECT count(*) FROM course_meta),(SELECT count(*) FROM source_documents),(SELECT count(*) FROM course_source_links),(SELECT count(*) FROM course_skill_weights);"
docker exec "$name" psql -U lms -d lms_reporting -P pager=off -F '|' -Atc "SELECT 'COURSE127',\"courseId\",status,\"reviewStatus\" FROM course_meta WHERE \"courseId\"='127'; SELECT 'SOURCE_BEFORE',count(*) FROM course_source_links WHERE \"courseId\"='127'; SELECT 'SKILL_BEFORE',count(*) FROM course_skill_weights WHERE \"courseId\"='127';"
echo '=== BACKUP ==='
ls -l "$dest"
cat "$backup_dir/reporting-before.dump.sha256"
