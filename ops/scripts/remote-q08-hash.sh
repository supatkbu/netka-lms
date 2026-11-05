#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
docker exec "$db" psql -U lms -d lms_reporting -Atc "SELECT md5(\"questionText\"),md5(explanation),status,COALESCE(\"reviewedBy\",'<null>') FROM question_bank_items WHERE \"questionCode\"='NLG101-Q08';"
