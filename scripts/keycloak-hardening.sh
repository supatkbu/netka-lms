#!/bin/sh
# Keycloak security hardening — idempotent, safe to re-run.
#
# Fills the "Auth/Security" gap from the 2026-07-27 Gap Analysis: the
# netka-academy realm was only ever configured by hand through the Admin
# Console (see docs-keycloak-setup.md), which has no realm export/import in
# docker-compose.yml — if the keycloak_data volume is ever recreated, every
# setting this script applies would silently revert to Keycloak's defaults
# (forgot-password OFF, brute-force protection OFF) with no one noticing
# until an incident. Running this script is now the reproducible source of
# truth for these settings, not a one-time click-through.
#
# Usage (from the host):
#   docker exec -i netka-keycloak sh < scripts/keycloak-hardening.sh
#
# What this does NOT do: configure the "require MFA for admin" conditional
# OTP flow. That's a browser-flow edit (duplicate flow, add a role-conditional
# OTP subflow) that's inherently a visual Admin Console task — scripting it
# blind via kcadm risks misconfiguring the login flow for every role, not
# just admin. See docs-keycloak-setup.md's "MFA for admin" section for the
# exact manual steps instead.

set -e

KC_BIN=/opt/keycloak/bin/kcadm.sh
REALM=netka-academy
ADMIN_USER="${KEYCLOAK_ADMIN:-admin}"
ADMIN_PASSWORD="${KEYCLOAK_ADMIN_PASSWORD:?KEYCLOAK_ADMIN_PASSWORD env var is required}"

echo "== Logging into Keycloak as $ADMIN_USER =="
"$KC_BIN" config credentials --server http://localhost:8080 --realm master --user "$ADMIN_USER" --password "$ADMIN_PASSWORD"

echo "== Enabling 'Forgot password' on realm $REALM =="
# Turns on the login page's forgot-password link + required-action email flow.
# Still needs SMTP configured (see docs-keycloak-setup.md) before the reset
# email actually sends — this only unlocks the feature at the realm level.
"$KC_BIN" update realms/$REALM -s resetPasswordAllowed=true

echo "== Enabling brute-force / login lockout protection on realm $REALM =="
# Defaults (bruteForceProtected=false, failureFactor=30) meant an attacker
# effectively had unlimited password guesses. 5 failures -> temporary lock,
# wait time doubling each subsequent failure, capped at 15 minutes.
"$KC_BIN" update realms/$REALM \
  -s bruteForceProtected=true \
  -s permanentLockout=false \
  -s failureFactor=5 \
  -s waitIncrementSeconds=60 \
  -s maxFailureWaitSeconds=900 \
  -s maxDeltaTimeSeconds=43200 \
  -s quickLoginCheckMilliSeconds=1000 \
  -s minimumQuickLoginWaitSeconds=60

echo "== Verifying =="
"$KC_BIN" get realms/$REALM | grep -E '"resetPasswordAllowed"|"bruteForceProtected"|"failureFactor"|"waitIncrementSeconds"'

echo "== Done. Realm $REALM: forgot-password + brute-force protection are now on. =="
echo "See docs-keycloak-setup.md for: SMTP setup (required for reset emails to actually send) and the manual admin-MFA flow steps."
