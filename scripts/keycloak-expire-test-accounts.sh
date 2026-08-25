#!/bin/sh
# Disables test accounts whose `lms_test_expires_at` user attribute is an
# ISO date (YYYY-MM-DD) earlier than today. Intended for a daily scheduler.
set -eu
KC="${KCADM_PATH:-/opt/keycloak/bin/kcadm.sh}"
KC_SERVER="${KEYCLOAK_SERVER:-http://localhost:8080}"
REALM="${KEYCLOAK_REALM:-netka-academy}"
TODAY="${TODAY_OVERRIDE:-$(date -u +%F)}"
DRY_RUN="${DRY_RUN:-false}"

case "$TODAY" in
  ????-??-??) ;;
  *) echo "Invalid date: $TODAY (expected YYYY-MM-DD)" >&2; exit 2 ;;
esac

"$KC" config credentials --server "$KC_SERVER" --realm master --user "${KEYCLOAK_ADMIN:-admin}" --password "${KEYCLOAK_ADMIN_PASSWORD:?required}"
"$KC" get users -r "$REALM" -q max=500 --fields id,username,enabled,attributes --format csv --noquotes | while IFS=, read -r id username enabled attributes; do
  expiry=$(printf '%s' "$attributes" | sed -n 's/.*lms_test_expires_at=\[\([^]]*\)\].*/\1/p')
  [ -n "$expiry" ] || continue
  if [ "$expiry" \< "$TODAY" ]; then
    echo "Disabling expired test account: $username ($expiry)"
    if [ "$DRY_RUN" != "true" ]; then
      "$KC" update users/"$id" -r "$REALM" -s enabled=false
    fi
  fi
done
