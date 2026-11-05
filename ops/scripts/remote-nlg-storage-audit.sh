#!/usr/bin/env bash
set -euo pipefail
DB=$(docker ps --format '{{.ID}} {{.Names}}' | awk '$2 ~ /reporting-db/ {print $1; exit}')
MC=$(docker ps --format '{{.ID}} {{.Names}}' | awk '$2 ~ /minio/ {print $1; exit}')
declare -A total ok missing mismatch
while IFS='|' read -r cid expected key; do
  [[ -z "$cid" ]] && continue
  total[$cid]=$(( ${total[$cid]:-0} + 1 ))
  out=$(docker exec "$MC" mc stat --json "nkslocal/netka-content/$key" 2>/dev/null || true)
  if [[ -z "$out" ]]; then
    missing[$cid]=$(( ${missing[$cid]:-0} + 1 ))
  elif grep -Eq '"size"[[:space:]]*:[[:space:]]*'"$expected"'([,}])' <<<"$out"; then
    ok[$cid]=$(( ${ok[$cid]:-0} + 1 ))
  else
    mismatch[$cid]=$(( ${mismatch[$cid]:-0} + 1 ))
  fi
done < <(docker exec "$DB" psql -U lms -d lms_reporting -At -F '|' -c '
SELECT c."courseId", f."fileSizeBytes", f."storageKey"
FROM course_meta c JOIN chapters ch ON ch."courseId"::text=c."courseId"::text
JOIN lessons l ON l."chapterId"::text=ch."chapterId"::text
JOIN content_files f ON f."lessonId"::text=l."lessonId"::text
WHERE c."courseId"::int IN (127,128,129,130,131,132,133,134,135,136,137,139,140,141,142,143,144,145);
')
for cid in $(printf '%s\n' "${!total[@]}" | sort -n); do
  printf 'STORAGE|%s|%s|%s|%s|%s\n' "$cid" "${total[$cid]}" "${ok[$cid]:-0}" "${missing[$cid]:-0}" "${mismatch[$cid]:-0}"
done
