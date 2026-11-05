#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
echo '=== BACKUPS ==='
ls -lhtr /tmp/nlg101-course127-before-*.dump | tail -n 3
echo '=== DB ==='
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT 'COURSE',"courseId",status,"reviewStatus",COALESCE("reviewedBy",''),COALESCE("reviewedAt"::text,'') FROM course_meta WHERE "courseId"='127';
SELECT 'SKILL',"courseId","skillName",weight FROM course_skill_weights WHERE "courseId"='127';
SELECT 'SKILL_TOTAL',"skillName",sum(weight) FROM course_skill_weights WHERE "skillName"='NLG' GROUP BY "skillName";
SELECT 'SOURCE',l."linkId",l."sourceDocumentId",d."fileName",d.status,d."isLatestVersion",d."containsSensitiveData",l."linkType",COALESCE(l.notes,'')
FROM course_source_links l JOIN source_documents d ON d."sourceDocumentId"::text=l."sourceDocumentId"
WHERE l."courseId"='127' ORDER BY d."fileName";
SELECT 'COUNTS',(SELECT count(*) FROM course_source_links WHERE "courseId"='127'),(SELECT count(*) FROM course_skill_weights WHERE "courseId"='127'),(SELECT count(*) FROM content_reviews WHERE "courseId"='127');
SQL
