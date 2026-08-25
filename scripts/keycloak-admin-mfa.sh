#!/bin/sh
# DEPRECATED SECURITY CONTROL — intentionally fail-closed.
#
# This legacy script previously mutated requiredActions for admin-role users
# without verifying the bound browser flow or carrying a Human Gate reference.
# OTP enforcement is now preflighted/applied by keycloak-security-baseline.sh
# and evidenced by keycloak-security-verify.sh.

set -eu

cat >&2 <<'EOF'
status=BLOCKED_DEPRECATED
risk=P1_SECURITY_POLICY_GATE_BYPASS
replacement=scripts/keycloak-security-baseline.sh
verification=scripts/keycloak-security-verify.sh
required_mode=plan_then_human_review_then_approved_apply
note=This script made no credential, network, or Keycloak call.
EOF

exit 3
