# Restore runbook — Netka Academy LMS backups

> **Update 2026-10-08: production (Swarm) backups restore-tested.** After the
> VMware storage incident of 2026-10-07/08, set `2026-10-08` (2.0G, taken by
> `backup-daily.sh` on nks-lms-proxy) was restored on nks-lms-staging with
> `scripts/backup-hardening-20261008/restore-test.sh` into `--network none`
> throwaway containers: sha256 all OK; keycloak 94 tables / 21 users;
> reporting 95 tables (pii_access_logs=14011, question_bank_items=3386,
> lessons=413); moodle 495 tables / 35 users / 26 courses; 0 SQL errors once
> the dump owner roles exist; all 3 tar.gz pass `gzip -t`. A verified copy of
> the same set is on the NAS at `\\10.1.1.71\File Share\Netka2\LMS-System-Backups\2026-10-08`.
> The local Docker-Desktop sections below describe the retired pre-Swarm setup.

Last verified working end-to-end: **2026-08-17**, restoring `reporting.sql`
from that day's `D:\LMS\backups\2026-08-17\` backup into an isolated
throwaway container. This is the first time a restore had ever actually
been tested (see "Why this doc exists" below) — follow the exact sequence
here rather than re-deriving it under incident pressure.

## What backups exist and where

- **Local**: `D:\LMS\backups\<YYYY-MM-DD>\` — produced nightly by
  `scripts\backup-daily.ps1` (Moodle/MariaDB, Reporting/Postgres,
  Vector/Postgres, Keycloak/Postgres dumps as `.sql` files, plus MinIO,
  Moodle HTML, Moodle file data, Redis persistence, and retained Keycloak
  rollback volumes). Every new backup also contains `backup-manifest.json`
  with byte sizes and SHA-256 hashes. 14-day local retention.
- **Off-host mirror**: `Z:\LMS-System-Backups\<YYYY-MM-DD>\` (network share
  `\\10.1.1.71\File Share\Netka2`) — produced by
  `scripts\backup-mirror-offhost.ps1`, chained as a second action on the
  same scheduled task right after `backup-daily.ps1`. 60-day retention
  there. Identical byte-for-byte copy of the local dated folder (verified
  by size + SHA256 match on 2026-08-17).

## IMPORTANT: encoding bug in backups from 2026-08-05 and 2026-08-14

Found by this restore test. `backup-daily.ps1` used to write dumps with
PowerShell's native `>` redirection (`pg_dump ... > file.sql`). Windows
PowerShell decodes the child process's stdout and re-encodes it as
**UTF-16LE with a BOM** when writing to a file via `>` — NOT the plain
UTF-8 that `pg_dump`/`mariadb-dump` actually emit. Every `.sql` file this
script produced through the 2026-08-14 backup is affected. The files
exist, are non-zero-byte, and pass every check the script itself ran —
the corruption is only visible when you actually try to restore one
(`psql -f` fails with `ERROR: invalid byte sequence for encoding "UTF8"`).

This is fixed in `backup-daily.ps1` as of 2026-08-17 (dumps now go through
`Start-Process -RedirectStandardOutput`, which redirects the raw stdout
handle with no text reinterpretation). **Backups from 2026-08-17 onward
are plain UTF-8 and restore directly.** Backups from **2026-08-05 and
2026-08-14 are UTF-16LE** and need a one-time conversion before they'll
restore:

```powershell
Get-Content 'D:\LMS\backups\2026-08-14\reporting.sql' -Raw -Encoding Unicode |
    Set-Content 'D:\LMS\backups\2026-08-14\reporting-utf8.sql' -Encoding utf8
```
(then use `reporting-utf8.sql` in the restore steps below instead of the
original). Quick way to check which kind a given dump file is before
trying to restore it — first two bytes `FF FE` = UTF-16LE (needs
conversion above), anything else (typically `2D 2D` = `--`) = plain UTF-8
(restores directly):
```powershell
Get-Content '<path>\reporting.sql' -TotalCount 1 -Encoding Byte -ReadCount 4
```

## How to restore (verified sequence, reporting DB)

Never restore into the live `netka-reporting-db` — always use an isolated,
differently-named throwaway container so this can't touch production.

### Migration safety gate

The current application does not yet have a complete, reviewed TypeORM migration
baseline. `backend/src/pdpa/migrations` contains a targeted SQL patch only and
must not be treated as a full-schema baseline. Until the baseline is inventoried
and independently reviewed, production startup is expected to fail with
`BASELINE_REQUIRED`.

Before any migration action:

1. Create a fresh dated backup with `backup-daily.ps1 -SkipRetentionCleanup`
   and verify every file against `backup-manifest.json` before copying it.
2. Restore `reporting.sql` into an isolated container using this runbook.
3. Compare schema and representative row counts with the source database.
4. Run the backend static/migration preflight against the isolated database.
5. Obtain the normal AG23/AG24 QC and release authorization. Do not run
   `migration:run` or `migration:revert` against production as troubleshooting.

The preflight is read-only; it reports missing baseline or pending migrations and
never applies them. `docker compose down -v` is forbidden because it destroys all
project volumes and cannot serve as rollback.

```bash
# 1. Start an isolated throwaway Postgres container (same image digest as
#    docker-compose.yml's reporting-db, different name/port than production)
docker run --rm -d --name netka-restore-test-reporting-db \
  -e POSTGRES_USER=lms \
  -e POSTGRES_PASSWORD=<any-throwaway-password> \
  -e POSTGRES_DB=lms_reporting \
  -p 15433:5432 \
  postgres@sha256:fe03a7605299a34ddf5e4f285dff78c3d7190a576b3c6b46f2fcff69f4bffd54

# 2. Wait for it to be ready
docker exec netka-restore-test-reporting-db pg_isready -U lms -d lms_reporting

# 3. Copy the dump in (Windows-style path for the local source arg)
docker cp "D:\LMS\backups\2026-08-17\reporting.sql" netka-restore-test-reporting-db:/tmp/reporting.sql

# 4. Restore (the throwaway container starts with an empty-but-initialized
#    lms_reporting DB; pg_dump's plain-SQL output recreates schema + data
#    via CREATE/COPY statements, so this is enough — no dropdb/createdb
#    needed for a fresh container)
docker exec -e PGPASSWORD=<same-throwaway-password> netka-restore-test-reporting-db \
  psql -U lms -d lms_reporting -f /tmp/reporting.sql

# 5. Verify real data actually came back - row counts against known tables
docker exec netka-restore-test-reporting-db \
  psql -U lms -d lms_reporting -c "SELECT 'content_files' t, count(*) c FROM content_files UNION ALL SELECT 'enrollments', count(*) FROM enrollments UNION ALL SELECT 'question_bank_items', count(*) FROM question_bank_items UNION ALL SELECT 'impersonation_audit_logs', count(*) FROM impersonation_audit_logs;"
# compare against the same query run against the live netka-reporting-db

# 6. Tear down - do not leave the throwaway container running
docker rm -f netka-restore-test-reporting-db
```

Verified 2026-08-17 result: row counts matched the live DB exactly
(`content_files`=108, `enrollments`=9, `question_bank_items`=1136,
`impersonation_audit_logs`=57), and a 3-row spot-check of `enrollments`
(`enrollmentId`/`userId`/`courseId`/`status`) matched exactly.

### Notes / gotchas hit while doing this the first time

- Running this from a Git Bash / MSYS shell: paths starting with `/` passed
  to `docker exec ...` get silently rewritten to Windows paths by MSYS's
  automatic path conversion (e.g. `/tmp/reporting.sql` becomes
  `C:/Users/.../Temp/reporting.sql`, which doesn't exist inside the Linux
  container). Set `MSYS_NO_PATHCONV=1` in the shell before running `docker
  exec`/`docker cp` commands that reference in-container paths. Conversely,
  `docker cp`'s *local* source path should stay in native Windows form
  (`C:\Users\...`), not POSIX form.
- Same restore approach applies to the other three DBs
  (`moodle.sql`→MariaDB via `mariadb`/`mysql` client, `vector.sql` and
  `keycloak.sql`→Postgres same as above) — swap the image/container
  name/credentials accordingly. Not all four were restore-tested on
  2026-08-17 (reporting-db was chosen as the fastest/lowest-risk one to
  prove the mechanism); the mechanism (isolated throwaway container +
  `psql -f`/dump restore + row-count verification + teardown) is the same
  for all of them.
- `minio-data.tar.gz` restore (not tested 2026-08-17): would be
  `docker run --rm -v <throwaway-volume>:/to -v <extracted-dir>:/from
  alpine sh -c "tar xzf /from/minio-data.tar.gz -C /to"` into a throwaway
  volume, never the live `lms-project_minio_data` volume.
- `moodle-html.tar.gz`, `moodledata.tar.gz`, `redis-data.tar.gz`, and
  `keycloak-data.tar.gz` follow the same isolated-volume pattern. Their
  presence and hashes improve backup coverage but are **not restore proof**;
  each still requires an isolated restore and application-level reconciliation.

## Why this doc exists

Before 2026-08-17, backups existed and were verified only by "the file is
there and non-zero-byte" — never by an actual restore. That check missed
the UTF-16LE encoding bug entirely, because a corrupted-for-restore file
is still a non-empty file. "We have backups" was unverified until this
runbook was written and run once, end to end, for real.
