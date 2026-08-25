#!/bin/sh
# DEPRECATED SECURITY CONTROL — intentionally fail-closed.
#
# This legacy script previously embedded unapproved brute-force values and
# mutated Keycloak immediately. That bypassed the AG02/Human Gate introduced by
# scripts/keycloak-security-baseline.sh. It must remain non-mutating so old
# runbooks, shell history, or automation cannot silently re-enable the bypass.

set -eu

cat >&2 <<'EOF'
status=BLOCKED_DEPRECATED
risk=P1_SECURITY_POLICY_GATE_BYPASS
replacement=scripts/keycloak-security-baseline.sh
required_mode=plan_then_human_review_then_approved_apply
note=This script made no credential, network, or Keycloak call.
note=resetPasswordAllowed is not managed by the replacement baseline and remains MISSING_DEPENDENCY until an approved control owns it.
EOF

exit 3
