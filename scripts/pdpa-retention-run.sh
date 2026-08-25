#!/bin/sh
set -eu
MODE="${PDPA_PURGE_MODE:-dry-run}"
case "$MODE" in dry-run|apply) ;; *) echo "PDPA_PURGE_MODE must be dry-run or apply" >&2; exit 2;; esac
for value in "${NOTIFICATION_RETENTION_DAYS:-180}" "${PII_AUDIT_RETENTION_DAYS:-365}" "${ORG_AUDIT_RETENTION_DAYS:-730}" "${DSR_RETENTION_DAYS:-1095}"; do
  case "$value" in ''|*[!0-9]*) echo "Retention days must be integers" >&2; exit 2;; esac
done

PSQL="psql -v ON_ERROR_STOP=1"
$PSQL <<SQL
CREATE TABLE IF NOT EXISTS pdpa_retention_runs (
  run_id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  mode varchar NOT NULL,
  started_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp,
  result jsonb
);
INSERT INTO pdpa_retention_runs(mode, result, completed_at)
SELECT '$MODE', jsonb_build_object(
  'notifications', (SELECT count(*) FROM notifications WHERE "createdAt" < now() - interval '${NOTIFICATION_RETENTION_DAYS:-180} days'),
  'pii_access_logs', (SELECT count(*) FROM pii_access_logs WHERE "createdAt" < now() - interval '${PII_AUDIT_RETENTION_DAYS:-365} days'),
  'impersonation_audit_logs', (SELECT count(*) FROM impersonation_audit_logs WHERE "createdAt" < now() - interval '${PII_AUDIT_RETENTION_DAYS:-365} days'),
  'org_audit_logs', (SELECT count(*) FROM org_audit_logs WHERE "createdAt" < now() - interval '${ORG_AUDIT_RETENTION_DAYS:-730} days'),
  'dsr_audit_logs', (SELECT count(*) FROM dsr_audit_logs WHERE "createdAt" < now() - interval '${DSR_RETENTION_DAYS:-1095} days'),
  'completed_dsr', (SELECT count(*) FROM data_subject_requests WHERE status IN ('completed','rejected') AND "handledAt" < now() - interval '${DSR_RETENTION_DAYS:-1095} days')
), now();
SELECT mode, started_at, result FROM pdpa_retention_runs ORDER BY started_at DESC LIMIT 1;
SQL

if [ "$MODE" = "apply" ]; then
  $PSQL <<SQL
BEGIN;
DELETE FROM notifications WHERE "createdAt" < now() - interval '${NOTIFICATION_RETENTION_DAYS:-180} days';
DELETE FROM pii_access_logs WHERE "createdAt" < now() - interval '${PII_AUDIT_RETENTION_DAYS:-365} days';
DELETE FROM impersonation_audit_logs WHERE "createdAt" < now() - interval '${PII_AUDIT_RETENTION_DAYS:-365} days';
DELETE FROM org_audit_logs WHERE "createdAt" < now() - interval '${ORG_AUDIT_RETENTION_DAYS:-730} days';
DELETE FROM dsr_audit_logs WHERE "createdAt" < now() - interval '${DSR_RETENTION_DAYS:-1095} days';
DELETE FROM data_subject_requests WHERE status IN ('completed','rejected') AND "handledAt" < now() - interval '${DSR_RETENTION_DAYS:-1095} days';
COMMIT;
SQL
fi
touch /tmp/pdpa-retention-last-success
