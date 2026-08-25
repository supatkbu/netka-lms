#!/bin/sh
# Runs account expiry once at startup and then every 24 hours. A failure is
# retried after five minutes so a transient Keycloak restart does not silently
# disable the control.
set -u
INTERVAL_SECONDS="${EXPIRY_INTERVAL_SECONDS:-86400}"
RETRY_SECONDS="${EXPIRY_RETRY_SECONDS:-300}"

case "$INTERVAL_SECONDS:$RETRY_SECONDS" in
  *[!0-9:]*|:*) echo "Scheduler intervals must be positive integers" >&2; exit 2 ;;
esac

while true; do
  rm -f /tmp/expiry-last-success
  if /bin/sh /tmp/keycloak-expire-test-accounts.sh; then
    touch /tmp/expiry-last-success
    sleep "$INTERVAL_SECONDS"
  else
    echo "Test-account expiry failed; retrying in ${RETRY_SECONDS}s" >&2
    sleep "$RETRY_SECONDS"
  fi
done
