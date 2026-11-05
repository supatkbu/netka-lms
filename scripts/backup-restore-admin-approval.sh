#!/usr/bin/env bash
# Run in Supat's Git Bash after read-only preflight. No service update or migration.
# Creates a fresh reporting backup, compares all public-table counts before/after,
# and restores to an isolated tmpfs-backed container. Never touches live DB rows.
set -euo pipefail
cd /d/LMS/wt-exec-overdue
[[ "${1:-}" == '--backup-restore' ]] || { echo 'Usage: bash scripts/backup-restore-admin-approval.sh --backup-restore'; exit 2; }
run="admin-approval-$(date -u +%Y%m%dT%H%M%SZ)-$$"
audit_dir="/d/LMS/.Codex/backups/admin-course-approval/$run"
source_dir="/home/netka/backups/$run"
restore_dir="/home/netka/restore-tests/$run"
mkdir -p "$audit_dir"
chmod 700 "$audit_dir"
umask 077
exec > >(tee "$audit_dir/backup-restore.log") 2>&1
printf 'AUDIT_DIRECTORY %s\n' "$audit_dir"

ssh -o ConnectTimeout=10 nks-lms-data "bash -s -- $run" <<'SOURCE'
set -euo pipefail
umask 077
run=$1
[[ "$run" =~ ^admin-approval-[0-9]{8}T[0-9]{6}Z-[0-9]+$ ]] || exit 2
directory="/home/netka/backups/$run"
mapfile -t containers < <(docker ps --filter label=com.docker.swarm.service.name=netka_reporting-db --format '{{.ID}}')
[[ ${#containers[@]} == 1 ]] || { echo 'STOP: expected exactly one live reporting DB on data host'; exit 1; }
cid=${containers[0]}
image=$(docker inspect --format '{{.Config.Image}}' "$cid")
expected='postgres@sha256:fe03a7605299a34ddf5e4f285dff78c3d7190a576b3c6b46f2fcff69f4bffd54'
[[ "$image" == "$expected" ]] || { echo 'STOP: reporting image differs from preflight'; exit 1; }
db_user=$(docker exec "$cid" printenv POSTGRES_USER)
db_name=$(docker exec "$cid" printenv POSTGRES_DB)
pgdata=$(docker exec "$cid" printenv PGDATA)
[[ "$db_user" =~ ^[A-Za-z_][A-Za-z0-9_]*$ && "$db_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || { echo 'STOP: unexpected database metadata'; exit 1; }
[[ "$pgdata" =~ ^/var/lib/postgresql/[A-Za-z0-9_/-]+$ && "$pgdata" != *'..'* ]] || exit 1
mkdir -p /home/netka/backups
mkdir "$directory"
printf 'IMAGE=%s\nUSER=%s\nDATABASE=%s\nPGDATA=%s\nSOURCE_CONTAINER=%s\n' "$image" "$db_user" "$db_name" "$pgdata" "$cid" > "$directory/metadata.txt"
count_tables() {
  docker exec -i -e PGOPTIONS='-c default_transaction_read_only=on' "$cid" \
    psql -X -qAt -v ON_ERROR_STOP=1 -U "$db_user" -d "$db_name" <<'SQL'
SELECT format('SELECT %L || chr(9) || count(*)::text FROM %I.%I;', tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
\gexec
SQL
}
count_tables > "$directory/source-before.tsv"
[[ -s "$directory/source-before.tsv" ]] || { echo 'STOP: no source public tables'; exit 1; }
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' "$cid" \
  pg_dump -U "$db_user" -d "$db_name" --format=custom --no-owner --no-acl \
  > "$directory/reporting.dump"
count_tables > "$directory/source-after.tsv"
cmp -s "$directory/source-before.tsv" "$directory/source-after.tsv" || {
  echo 'STOP: live table counts changed during backup. Backup retained; no restore or rollout.'
  exit 1
}
[[ -s "$directory/reporting.dump" ]] || exit 1
cd "$directory"
sha256sum reporting.dump source-before.tsv source-after.tsv metadata.txt > SHA256SUMS
printf 'FRESH_BACKUP_READY %s\n' "$directory"
SOURCE

for file in reporting.dump source-before.tsv source-after.tsv metadata.txt SHA256SUMS; do
  scp "nks-lms-data:$source_dir/$file" "$audit_dir/$file"
done
(cd "$audit_dir" && sha256sum -c SHA256SUMS)
cmp -s "$audit_dir/source-before.tsv" "$audit_dir/source-after.tsv"

ssh -o ConnectTimeout=10 nks-lms-ops "bash -s -- $run" <<'PREPARE'
set -euo pipefail
umask 077
[[ "$1" =~ ^admin-approval-[0-9]{8}T[0-9]{6}Z-[0-9]+$ ]] || exit 2
mkdir -p /home/netka/restore-tests
mkdir "/home/netka/restore-tests/$1"
PREPARE
for file in reporting.dump source-before.tsv source-after.tsv metadata.txt SHA256SUMS; do
  scp "$audit_dir/$file" "nks-lms-ops:$restore_dir/$file"
done

ssh -o ConnectTimeout=10 nks-lms-ops "bash -s -- $run" <<'RESTORE'
set -euo pipefail
umask 077
run=$1
[[ "$run" =~ ^admin-approval-[0-9]{8}T[0-9]{6}Z-[0-9]+$ ]] || exit 2
directory="/home/netka/restore-tests/$run"
cd "$directory"
sha256sum -c SHA256SUMS
image=$(sed -n 's/^IMAGE=//p' metadata.txt)
db_user=$(sed -n 's/^USER=//p' metadata.txt)
db_name=$(sed -n 's/^DATABASE=//p' metadata.txt)
pgdata=$(sed -n 's/^PGDATA=//p' metadata.txt)
[[ "$image" == 'postgres@sha256:fe03a7605299a34ddf5e4f285dff78c3d7190a576b3c6b46f2fcff69f4bffd54' ]] || exit 1
[[ "$db_user" =~ ^[A-Za-z_][A-Za-z0-9_]*$ && "$db_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || exit 1
[[ "$pgdata" =~ ^/var/lib/postgresql/[A-Za-z0-9_/-]+$ && "$pgdata" != *'..'* ]] || exit 1
# Never pull or substitute an unverified image automatically.
docker image inspect "$image" --format '{{.Id}}' > restore-image.txt || {
  echo 'STOP: pinned PostgreSQL image unavailable on ops. Backup retained; no test container created.'
  exit 1
}
name="restore-$run"
! docker container inspect "$name" >/dev/null 2>&1 || { echo 'STOP: restore target name already exists'; exit 1; }
POSTGRES_PASSWORD=$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')
export POSTGRES_PASSWORD
restore_id=''
stop_test_container() {
  if [[ -n "$restore_id" ]]; then
    label=$(docker inspect --format '{{index .Config.Labels "netka.release-restore"}}' "$restore_id" 2>/dev/null || true)
    if [[ "$label" == "$run" ]]; then
      docker stop --time 20 "$restore_id" >/dev/null
    else
      echo 'STOP: test-container ownership could not be verified; no cleanup attempted.'
      return 1
    fi
  fi
}
trap stop_test_container EXIT
restore_id=$(docker run -d --pull=never --network none --name "$name" \
  --label "netka.release-restore=$run" \
  --tmpfs "$pgdata:rw,size=1g" \
  -e POSTGRES_PASSWORD -e "POSTGRES_USER=$db_user" -e "POSTGRES_DB=$db_name" \
  -e "PGDATA=$pgdata" "$image")
unset POSTGRES_PASSWORD
[[ "$restore_id" =~ ^[a-f0-9]{64}$ ]] || exit 1
network=$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$restore_id")
ports=$(docker inspect --format '{{json .HostConfig.PortBindings}}' "$restore_id")
[[ "$network" == none && ( "$ports" == null || "$ports" == '{}' ) ]] || { echo 'STOP: restore isolation check failed'; exit 1; }
actual_pgdata=$(docker exec "$restore_id" printenv PGDATA)
tmpfs_options=$(docker inspect --format "{{index .HostConfig.Tmpfs \"$pgdata\"}}" "$restore_id")
[[ "$actual_pgdata" == "$pgdata" && "$tmpfs_options" == rw,* ]] || { echo 'STOP: restore PGDATA/tmpfs check failed'; exit 1; }
printf 'RESTORE_TARGET %s %s network=%s no_published_ports\n' "$name" "$restore_id" "$network"
ready=false
for attempt in {1..60}; do
  if docker exec "$restore_id" sh -c 'test "$(cat /proc/1/comm)" = postgres' >/dev/null 2>&1 \
    && docker exec "$restore_id" psql -X -qAt -v ON_ERROR_STOP=1 -U "$db_user" -d "$db_name" -c 'SELECT 1' >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
[[ "$ready" == true ]] || { echo 'STOP: test PostgreSQL did not become ready'; exit 1; }
if ! docker exec -i "$restore_id" pg_restore --exit-on-error --no-owner --no-acl \
  -U "$db_user" -d "$db_name" < reporting.dump > restore-private.log 2>&1; then
  echo 'STOP: isolated restore failed. Private diagnostic log retained on ops; do not paste it unredacted.'
  exit 1
fi
docker exec -i -e PGOPTIONS='-c default_transaction_read_only=on' "$restore_id" \
  psql -X -qAt -v ON_ERROR_STOP=1 -U "$db_user" -d "$db_name" > restored-counts.tsv <<'SQL'
SELECT format('SELECT %L || chr(9) || count(*)::text FROM %I.%I;', tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
\gexec
SQL
cmp -s source-before.tsv restored-counts.tsv || { echo 'STOP: restored public-table counts differ from source'; exit 1; }
tables=$(wc -l < restored-counts.tsv)
printf 'RESTORE_COUNTS_OK %s public tables match source before/after backup\n' "$tables" | tee restore-summary.txt
printf 'RESTORE_OK dump restored with zero pg_restore errors; test container will be stopped, not deleted.\n'
RESTORE

for file in restored-counts.tsv restore-summary.txt restore-image.txt; do
  scp "nks-lms-ops:$restore_dir/$file" "$audit_dir/$file"
done
printf 'BACKUP_RESTORE_COMPLETE. No production data writes, migrations, service updates or publication.\n'
printf 'SEND_REPORT %s/backup-restore.log\n' "$audit_dir"
