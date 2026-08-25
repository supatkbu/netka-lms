#!/bin/sh
# Read-only verification for the Keycloak realm security baseline.
# Prints line-oriented evidence suitable for capture in a review artifact.

set -eu

KC_BIN="${KC_KCADM_BIN:-/opt/keycloak/bin/kcadm.sh}"
PASS_COUNT=0
FAIL_COUNT=0
REVIEW_COUNT=0

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

require_var() {
  eval "value=\${$1-}"
  [ -n "$value" ] || fail "$1 is required; verification never assumes policy values"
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

record_check() {
  key=$1
  expected=$2
  actual=$3
  if [ "$expected" = "$actual" ]; then
    result=PASS
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    result=FAIL
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
  printf 'check.%s.expected=%s\n' "$key" "$expected"
  printf 'check.%s.actual=%s\n' "$key" "$actual"
  printf 'check.%s.result=%s\n' "$key" "$result"
}

record_boolean_check() {
  key=$1
  shift
  if "$@"; then
    actual=true
  else
    actual=false
  fi
  record_check "$key" true "$actual"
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
require_safe_name KEYCLOAK_AUTH_REALM
require_safe_name KC_ADMIN_ROLE_NAME
require_safe_flow_alias KC_ADMIN_OTP_FLOW_ALIAS
require_safe_flow_alias KC_ADMIN_OTP_SUBFLOW_ALIAS
require_var KEYCLOAK_SERVER_URL
require_var KEYCLOAK_ADMIN
require_var KEYCLOAK_ADMIN_PASSWORD
[ -z "${KC_ADMIN_OTP_TEST_EVIDENCE_ID:-}" ] || require_safe_reference KC_ADMIN_OTP_TEST_EVIDENCE_ID
[ -x "$KC_BIN" ] || fail "KC_KCADM_BIN is not executable: $KC_BIN"
case "$KEYCLOAK_SERVER_URL" in
  http://*|https://*) ;;
  *) fail "KEYCLOAK_SERVER_URL must start with http:// or https://" ;;
esac

printf 'keycloak_security_verification_version=1\n'
printf 'realm=%s\n' "$KEYCLOAK_REALM"
printf 'evidence_generated_at_utc=%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
printf 'credentials_redacted=true\n'

"$KC_BIN" config credentials \
  --server "$KEYCLOAK_SERVER_URL" \
  --realm "$KEYCLOAK_AUTH_REALM" \
  --user "$KEYCLOAK_ADMIN" \
  --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

realm_value() {
  "$KC_BIN" get "realms/$KEYCLOAK_REALM" --fields "$1" --format csv --noquotes | tail -n 1
}

record_check bruteForceProtected true "$(realm_value bruteForceProtected)"
record_check permanentLockout "$KC_BRUTE_FORCE_PERMANENT_LOCKOUT" "$(realm_value permanentLockout)"
record_check failureFactor "$KC_BRUTE_FORCE_FAILURE_FACTOR" "$(realm_value failureFactor)"
record_check waitIncrementSeconds "$KC_BRUTE_FORCE_WAIT_INCREMENT_SECONDS" "$(realm_value waitIncrementSeconds)"
record_check maxFailureWaitSeconds "$KC_BRUTE_FORCE_MAX_FAILURE_WAIT_SECONDS" "$(realm_value maxFailureWaitSeconds)"
record_check maxDeltaTimeSeconds "$KC_BRUTE_FORCE_MAX_DELTA_TIME_SECONDS" "$(realm_value maxDeltaTimeSeconds)"
record_check quickLoginCheckMilliSeconds "$KC_BRUTE_FORCE_QUICK_LOGIN_CHECK_MILLISECONDS" "$(realm_value quickLoginCheckMilliSeconds)"
record_check minimumQuickLoginWaitSeconds "$KC_BRUTE_FORCE_MIN_QUICK_LOGIN_WAIT_SECONDS" "$(realm_value minimumQuickLoginWaitSeconds)"
record_check ssoSessionIdleTimeout "$KC_SSO_SESSION_IDLE_SECONDS" "$(realm_value ssoSessionIdleTimeout)"
record_check ssoSessionMaxLifespan "$KC_SSO_SESSION_MAX_SECONDS" "$(realm_value ssoSessionMaxLifespan)"
record_check clientSessionIdleTimeout "$KC_CLIENT_SESSION_IDLE_SECONDS" "$(realm_value clientSessionIdleTimeout)"
record_check clientSessionMaxLifespan "$KC_CLIENT_SESSION_MAX_SECONDS" "$(realm_value clientSessionMaxLifespan)"
record_check browserFlow "$KC_ADMIN_OTP_FLOW_ALIAS" "$(realm_value browserFlow)"

flow_csv=$("$KC_BIN" get "authentication/flows/$KC_ADMIN_OTP_FLOW_ALIAS/executions" \
  -r "$KEYCLOAK_REALM" \
  --fields displayName,requirement,authenticationFlow,authenticationConfig,level \
  --format csv --noquotes 2>/dev/null || true)

subflow_level=$(printf '%s\n' "$flow_csv" | awk -F, -v alias="$KC_ADMIN_OTP_SUBFLOW_ALIAS" \
  '$1 == alias && $2 == "CONDITIONAL" && $3 == "true" { print $5; exit }')
record_boolean_check adminOtpConditionalSubflow test -n "$subflow_level"

subflow_children=""
if [ -n "$subflow_level" ]; then
  subflow_children=$(printf '%s\n' "$flow_csv" | awk -F, -v alias="$KC_ADMIN_OTP_SUBFLOW_ALIAS" '
    $1 == alias && $2 == "CONDITIONAL" && $3 == "true" { parent_level=$5; inside=1; next }
    inside && $5 <= parent_level { exit }
    inside { print }
  ')
fi

record_boolean_check adminOtpRequiredOtpForm sh -c \
  'printf "%s\n" "$1" | grep -Eq "^OTP Form,REQUIRED,"' sh "$subflow_children"

condition_config_id=$(printf '%s\n' "$subflow_children" | awk -F, '
  tolower($1) == "condition - user role" && $2 == "REQUIRED" { print $4; exit }
')
record_boolean_check adminOtpRequiredRoleCondition test -n "$condition_config_id"

condition_json=""
if [ -n "$condition_config_id" ]; then
  condition_json=$("$KC_BIN" get "authentication/config/$condition_config_id" -r "$KEYCLOAK_REALM" 2>/dev/null || true)
fi
record_boolean_check adminOtpRoleTarget sh -c \
  'printf "%s\n" "$1" | grep -Eq "\"condUserRole\"[[:space:]]*:[[:space:]]*\"$2\""' \
  sh "$condition_json" "$KC_ADMIN_ROLE_NAME"
record_boolean_check adminOtpRoleNotNegated sh -c \
  'printf "%s\n" "$1" | grep -Eq "\"negate\"[[:space:]]*:[[:space:]]*\"false\""' \
  sh "$condition_json"

# Enumerate all current members of the protected realm role. Evidence emits
# only a sequence number, not usernames or user IDs, to minimize personal data.
admin_count=0
admin_with_otp_count=0
first=0
page_size=100
while :; do
  page=$("$KC_BIN" get "roles/$KC_ADMIN_ROLE_NAME/users" -r "$KEYCLOAK_REALM" \
    -q first="$first" -q max="$page_size" \
    --fields id,username --format csv --noquotes)
  [ -n "$page" ] || break
  page_count=0
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    user_id=${line%%,*}
    [ -n "$user_id" ] || continue
    page_count=$((page_count + 1))
    admin_count=$((admin_count + 1))
    credential_types=$("$KC_BIN" get "users/$user_id/credentials" -r "$KEYCLOAK_REALM" \
      --fields type --format csv --noquotes 2>/dev/null || true)
    if printf '%s\n' "$credential_types" | grep -Eq '^otp$'; then
      otp_result=PASS
      admin_with_otp_count=$((admin_with_otp_count + 1))
    else
      otp_result=FAIL
    fi
    printf 'admin_otp_credential.member_index=%s result=%s\n' "$admin_count" "$otp_result"
  done <<EOF
$page
EOF
  [ "$page_count" -lt "$page_size" ] && break
  first=$((first + page_size))
done

record_boolean_check adminRoleHasMembers test "$admin_count" -gt 0
record_check adminOtpCredentialCoverage "$admin_count" "$admin_with_otp_count"

if [ -n "${KC_ADMIN_OTP_TEST_EVIDENCE_ID:-}" ]; then
  printf 'check.adminOtpLiveLoginEvidence.reference=%s\n' "$KC_ADMIN_OTP_TEST_EVIDENCE_ID"
  printf 'check.adminOtpLiveLoginEvidence.result=REFERENCED_NOT_INDEPENDENTLY_VERIFIED\n'
else
  REVIEW_COUNT=$((REVIEW_COUNT + 1))
  printf 'check.adminOtpLiveLoginEvidence.reference=\n'
  printf 'check.adminOtpLiveLoginEvidence.result=HUMAN_REVIEW_REQUIRED\n'
fi

printf 'summary.pass=%s\n' "$PASS_COUNT"
printf 'summary.fail=%s\n' "$FAIL_COUNT"
printf 'summary.human_review_required=%s\n' "$REVIEW_COUNT"

if [ "$FAIL_COUNT" -gt 0 ]; then
  printf 'status=FAIL\n'
  exit 1
fi
if [ "$REVIEW_COUNT" -gt 0 ]; then
  printf 'status=HUMAN_REVIEW_REQUIRED\n'
  exit 2
fi
printf 'status=PASS_WITH_HUMAN_EVIDENCE_REFERENCE_NOT_RELEASED\n'
