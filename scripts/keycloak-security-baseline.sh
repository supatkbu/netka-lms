#!/bin/sh
# Keycloak realm security baseline planner/applier.
#
# Safe default: KC_BASELINE_MODE defaults to "plan" and makes no network or
# Keycloak call. Apply is allowed only with explicit policy values, an approval
# reference, and an exact confirmation phrase. The script is idempotent because
# it writes the same realm representation values on every approved apply.

set -eu

MODE="${KC_BASELINE_MODE:-plan}"
KC_BIN="${KC_KCADM_BIN:-/opt/keycloak/bin/kcadm.sh}"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

require_var() {
  eval "value=\${$1-}"
  [ -n "$value" ] || fail "$1 is required; no security-policy default is assumed"
}

require_positive_integer() {
  require_var "$1"
  eval "value=\${$1}"
  case "$value" in
    *[!0-9]*|0|0*) fail "$1 must be a positive base-10 integer without leading zeroes" ;;
    *) ;;
  esac
}

require_boolean() {
  require_var "$1"
  eval "value=\${$1}"
  case "$value" in
    true|false) ;;
    *) fail "$1 must be exactly true or false" ;;
  esac
}

require_safe_name() {
  require_var "$1"
  eval "value=\${$1}"
  case "$value" in
    *[!A-Za-z0-9._-]*) fail "$1 may contain only letters, digits, dot, underscore, and hyphen" ;;
  esac
}

require_safe_flow_alias() {
  require_var "$1"
  eval "value=\${$1}"
  case "$value" in
    *[!A-Za-z0-9._\ -]*) fail "$1 contains an unsupported character" ;;
  esac
}

require_safe_reference() {
  require_var "$1"
  eval "value=\${$1}"
  case "$value" in
    *[!A-Za-z0-9._:/-]*) fail "$1 contains an unsupported character" ;;
  esac
}

for name in \
  KC_BRUTE_FORCE_FAILURE_FACTOR \
  KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS \
  KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS \
  KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS \
  KC_BRUTE_FORCE_QUICK_LOGIN_CHECK_MILLISECONDS \
  KC_BRUTE_FORCE_MIN_QUICK_LOGIN_WAIT_SECONDS \
  KC_SSO_SESSION_IDLE_SECONDS \
  KC_SSO_SESSION_MAX_SECONDS \
  KC_CLIENT_SESSION_IDLE_SECONDS \
  KC_CLIENT_SESSION_MAX_SECONDS
do
  require_positive_integer "$name"
done

require_boolean KC_BRUTE_FORCE_PERMANENT_LOCKOUT
require_safe_name KEYCLOAK_REALM
require_safe_name KC_ADMIN_ROLE_NAME
require_safe_flow_alias KC_ADMIN_OTP_FLOW_ALIAS
require_safe_flow_alias KC_ADMIN_OTP_SUBFLOW_ALIAS

[ "$KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS" -ge "$KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS" ] || \
  fail "KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS must be >= KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS"
[ "$KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS" -ge "$KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS" ] || \
  fail "KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS must be >= KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS"
[ "$KC_SSO_SESSION_MAX_SECONDS" -ge "$KC_SSO_SESSION_IDLE_SECONDS" ] || \
  fail "KC_SSO_SESSION_MAX_SECONDS must be >= KC_SSO_SESSION_IDLE_SECONDS"
[ "$KC_CLIENT_SESSION_MAX_SECONDS" -ge "$KC_CLIENT_SESSION_IDLE_SECONDS" ] || \
  fail "KC_CLIENT_SESSION_MAX_SECONDS must be >= KC_CLIENT_SESSION_IDLE_SECONDS"

print_plan() {
  cat <<EOF
keycloak_security_baseline_plan_version=1
mode=$MODE
realm=$KEYCLOAK_REALM
status=HUMAN_REVIEW_REQUIRED
change.bruteForceProtected=true
change.permanentLockout=$KC_BRUTE_FORCE_PERMANENT_LOCKOUT
change.failureFactor=$KC_BRUTE_FORCE_FAILURE_FACTOR
change.waitIncrementSeconds=$KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS
change.maxFailureWaitSeconds=$KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS
change.maxDeltaTimeSeconds=$KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS
change.quickLoginCheckMilliSeconds=$KC_BRUTE_FORCE_QUICK_LOGIN_CHECK_MILLISECONDS
change.minimumQuickLoginWaitSeconds=$KC_BRUTE_FORCE_MIN_QUICK_LOGIN_WAIT_SECONDS
change.ssoSessionIdleTimeout=$KC_SSO_SESSION_IDLE_SECONDS
change.ssoSessionMaxLifespan=$KC_SSO_SESSION_MAX_SECONDS
change.clientSessionIdleTimeout=$KC_CLIENT_SESSION_IDLE_SECONDS
change.clientSessionMaxLifespan=$KC_CLIENT_SESSION_MAX_SECONDS
precondition.browserFlow=$KC_ADMIN_OTP_FLOW_ALIAS
precondition.conditionalSubflow=$KC_ADMIN_OTP_SUBFLOW_ALIAS
precondition.adminRole=$KC_ADMIN_ROLE_NAME
note=The OTP flow is not created or modified by this script; apply first verifies its structure, then binds it.
note=No password, token, or current Keycloak state was read in plan mode.
EOF
}

case "$MODE" in
  plan)
    print_plan
    exit 0
    ;;
  apply) ;;
  *) fail "KC_BASELINE_MODE must be plan or apply" ;;
esac

require_safe_reference KC_BASELINE_HUMAN_APPROVAL_ID
require_var KC_BASELINE_APPLY_CONFIRM
[ "$KC_BASELINE_APPLY_CONFIRM" = "APPLY_APPROVED_SECURITY_BASELINE" ] || \
  fail "KC_BASELINE_APPLY_CONFIRM must equal APPLY_APPROVED_SECURITY_BASELINE"
require_var KEYCLOAK_SERVER_URL
require_safe_name KEYCLOAK_AUTH_REALM
require_var KEYCLOAK_ADMIN
require_var KEYCLOAK_ADMIN_PASSWORD
[ -x "$KC_BIN" ] || fail "KC_KCADM_BIN is not executable: $KC_BIN"
case "$KEYCLOAK_SERVER_URL" in
  http://*|https://*) ;;
  *) fail "KEYCLOAK_SERVER_URL must start with http:// or https://" ;;
esac

printf 'Authenticating to Keycloak; credentials will not be printed.\n'
"$KC_BIN" config credentials \
  --server "$KEYCLOAK_SERVER_URL" \
  --realm "$KEYCLOAK_AUTH_REALM" \
  --user "$KEYCLOAK_ADMIN" \
  --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

"$KC_BIN" get "roles/$KC_ADMIN_ROLE_NAME" -r "$KEYCLOAK_REALM" >/dev/null || \
  fail "KC_ADMIN_ROLE_NAME does not exist in the target realm"

# Do not bind an unverified browser flow. The expected subflow must be
# CONDITIONAL and contain a REQUIRED role condition plus REQUIRED OTP Form.
flow_csv=$("$KC_BIN" get "authentication/flows/$KC_ADMIN_OTP_FLOW_ALIAS/executions" \
  -r "$KEYCLOAK_REALM" \
  --fields displayName,requirement,authenticationFlow,authenticationConfig,level \
  --format csv --noquotes) || fail "unable to read expected OTP browser flow"

subflow_level=$(printf '%s\n' "$flow_csv" | awk -F, -v alias="$KC_ADMIN_OTP_SUBFLOW_ALIAS" \
  '$1 == alias && $2 == "CONDITIONAL" && $3 == "true" { print $5; exit }')
[ -n "$subflow_level" ] || fail "expected CONDITIONAL admin OTP subflow was not found"

subflow_children=$(printf '%s\n' "$flow_csv" | awk -F, -v alias="$KC_ADMIN_OTP_SUBFLOW_ALIAS" '
  $1 == alias && $2 == "CONDITIONAL" && $3 == "true" { parent_level=$5; inside=1; next }
  inside && $5 <= parent_level { exit }
  inside { print }
')

printf '%s\n' "$subflow_children" | grep -Eq '^OTP Form,REQUIRED,' || \
  fail "expected REQUIRED OTP Form was not found inside the admin OTP subflow"

condition_config_id=$(printf '%s\n' "$subflow_children" | awk -F, '
  tolower($1) == "condition - user role" && $2 == "REQUIRED" { print $4; exit }
')
[ -n "$condition_config_id" ] || \
  fail "expected REQUIRED Condition - user role was not found inside the admin OTP subflow"

condition_json=$("$KC_BIN" get "authentication/config/$condition_config_id" -r "$KEYCLOAK_REALM") || \
  fail "unable to read admin role condition configuration"
printf '%s\n' "$condition_json" | grep -Eq '"condUserRole"[[:space:]]*:[[:space:]]*"'"$KC_ADMIN_ROLE_NAME"'"' || \
  fail "admin OTP role condition does not target KC_ADMIN_ROLE_NAME"
printf '%s\n' "$condition_json" | grep -Eq '"negate"[[:space:]]*:[[:space:]]*"false"' || \
  fail "admin OTP role condition must explicitly set negate=false"

printf 'Applying approved realm values; approval_reference=%s\n' "$KC_BASELINE_HUMAN_APPROVAL_ID"
"$KC_BIN" update "realms/$KEYCLOAK_REALM" \
  -s bruteForceProtected=true \
  -s permanentLockout="$KC_BRUTE_FORCE_PERMANENT_LOCKOUT" \
  -s failureFactor="$KC_BRUTE_FORCE_FAILURE_FACTOR" \
  -s waitIncrementSeconds="$KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS" \
  -s maxFailureWaitSeconds="$KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS" \
  -s maxDeltaTimeSeconds="$KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS" \
  -s quickLoginCheckMilliSeconds="$KC_BRUTE_FORCE_QUICK_LOGIN_CHECK_MILLISECONDS" \
  -s minimumQuickLoginWaitSeconds="$KC_BRUTE_FORCE_MIN_QUICK_LOGIN_WAIT_SECONDS" \
  -s ssoSessionIdleTimeout="$KC_SSO_SESSION_IDLE_SECONDS" \
  -s ssoSessionMaxLifespan="$KC_SSO_SESSION_MAX_SECONDS" \
  -s clientSessionIdleTimeout="$KC_CLIENT_SESSION_IDLE_SECONDS" \
  -s clientSessionMaxLifespan="$KC_CLIENT_SESSION_MAX_SECONDS" \
  -s browserFlow="$KC_ADMIN_OTP_FLOW_ALIAS"

printf 'status=APPLIED_NOT_RELEASED\n'
printf 'next_step=Run scripts/keycloak-security-verify.sh with the same approved policy values.\n'
