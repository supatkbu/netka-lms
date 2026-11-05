#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT c."competencyId",c.name,c.status,COALESCE(c.description,''),s."skillId",s.name
FROM competencies c
LEFT JOIN competency_skills s ON s."competencyId"::text=c."competencyId"::text
WHERE c.status='active'
ORDER BY c.name,s.name;
SQL
