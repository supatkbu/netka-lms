#!/bin/sh
# Keycloak audit logging (events + admin events) — idempotent, safe to re-run.
#
# 2026-08-17 security audit found the netka-academy realm had NO audit trail
# at all: eventsEnabled=false and adminEventsEnabled=false, 0 rows in
# event_entity / admin_event_entity. That means zero record of admin actions
# (including admin-impersonation of users) — a security gap and a likely
# PDPA compliance requirement for this LMS. This script turns both on.
#
# Same pattern as keycloak-hardening.sh: docker-compose.yml has no realm
# export/import, so if keycloak_data volume is ever recreated this setting
# silently reverts to Keycloak defaults (both OFF) with no one noticing —
# re-run this script after any new environment/volume.
#
# Usage (from the host):
#   docker exec --env-file .secrets/keycloak-admin.env -i netka-keycloak sh < scripts/keycloak-audit-logging.sh
#
# NOTE: this only changes realm config (events on/off + retention). It does
# NOT touch login flows, sessions, or client config, and does not require a
# Keycloak restart — confirmed safe to apply against a live realm with
# active sessions.

set -e

KC_BIN=/opt/keycloak/bin/kcadm.sh
REALM=netka-academy
ADMIN_USER="${KEYCLOAK_ADMIN:-admin}"
ADMIN_PASSWORD="${KEYCLOAK_ADMIN_PASSWORD:?KEYCLOAK_ADMIN_PASSWORD env var is required}"

# 90 days, in seconds — matches this project's other 90-day-class retention
# defaults; event_entity/admin_event_entity rows older than this age out
# automatically instead of growing the DB unbounded forever.
EVENTS_EXPIRATION_SECONDS=7776000

echo "== Logging into Keycloak as $ADMIN_USER =="
"$KC_BIN" config credentials --server http://localhost:8080 --realm master --user "$ADMIN_USER" --password "$ADMIN_PASSWORD"

echo "== Enabling login events + admin events on realm $REALM =="
"$KC_BIN" update realms/$REALM \
  -s eventsEnabled=true \
  -s adminEventsEnabled=true \
  -s adminEventsDetailsEnabled=true \
  -s eventsExpiration=$EVENTS_EXPIRATION_SECONDS

echo "== Verifying =="
"$KC_BIN" get realms/$REALM | grep -E '"eventsEnabled"|"adminEventsEnabled"|"adminEventsDetailsEnabled"|"eventsExpiration"'

echo "== Done. Realm $REALM: login events + admin events (with request/response detail) are now on, expiring after $EVENTS_EXPIRATION_SECONDS seconds (90 days). =="
