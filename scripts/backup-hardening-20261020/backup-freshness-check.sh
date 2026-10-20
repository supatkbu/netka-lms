#!/usr/bin/env bash
# Dead-man check for the LMS prod backup (runs on nks-lms-proxy).
# backup-with-alert.sh only alerts when a run FAILS; if cron stops or the
# script never starts, nothing is sent. This runs a couple of hours after the
# scheduled backup and alerts if today's set is missing or incomplete on
# .183 (ops) or its mirror on .184 (staging). Silent on success.
# Cron (UTC): 0 8 * * 1-5   (backup is 05:00 UTC; this is 15:00 Thai)
set -uo pipefail

ENV_FILE=${ENV_FILE:-/home/netka/lms-swarm-health-monitor/.env}
TOKEN=$(grep -E '^LINE_TOKEN_LMS=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- | tr -d '"'"'"'\r')
KEY=/home/netka/.ssh/backup_agent_key
SSH="ssh -i $KEY -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new"
DATE=${CHECK_DATE:-$(date -u +%F)}
REQUIRED="backup-manifest.json keycloak.sql moodle.sql reporting.sql minio-data.tar.gz moodle-html.tar.gz moodledata.tar.gz"

problems=""
check() { # $1=label $2=host $3=dir
  local out f
  out=$($SSH "netka@$2" "ls -1 $3/$DATE 2>/dev/null; for f in $3/$DATE/*; do [ -s \"\$f\" ] || echo EMPTY:\$(basename \"\$f\"); done" 2>&1) || { problems="$problems\n- $1: cannot reach $2"; return; }
  for f in $REQUIRED; do
    echo "$out" | grep -qx "$f" || problems="$problems\n- $1: missing $f for $DATE"
  done
  echo "$out" | grep -q '^EMPTY:' && problems="$problems\n- $1: empty file(s) in $DATE"
}

check "ops(.183)" 10.1.1.183 '~/backups'
check "staging(.184)" 10.1.1.184 '~/backups-mirror'

[ -z "$problems" ] && exit 0

msg="⚠️ LMS PROD BACKUP MISSING/INCOMPLETE ($(date -u '+%Y-%m-%d %H:%M UTC'))$(printf "$problems")
ตรวจ: ~/logs/backup-daily.log และ crontab บน nks-lms-proxy"
if [ -z "$TOKEN" ]; then echo "[no LINE token] $msg" >&2; exit 1; fi
curl -sS -m 15 -X POST https://api.line.me/v2/bot/message/broadcast \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "$(jq -n --arg t "$msg" '{messages:[{type:"text",text:$t}]}')" >/dev/null || echo "LINE broadcast failed" >&2
exit 1
