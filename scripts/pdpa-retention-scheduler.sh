#!/bin/sh
set -u
INTERVAL="${PDPA_RETENTION_INTERVAL_SECONDS:-86400}"
case "$INTERVAL" in ''|*[!0-9]*) echo "invalid interval" >&2; exit 2;; esac
while true; do
  rm -f /tmp/pdpa-retention-last-success
  if /bin/sh /tmp/pdpa-retention-run.sh; then sleep "$INTERVAL"; else sleep 300; fi
done
