#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT 'VALID_SOURCE_LINKS', count(*), bool_and(d.status <> 'archived' AND d."isLatestVersion" AND NOT d."containsSensitiveData" AND ((d.status='uploaded' AND COALESCE(d."storageKey",'')<>'') OR (d.status='cataloged' AND COALESCE(d."sourcePath",'')<>'')))
FROM course_source_links l JOIN source_documents d ON d."sourceDocumentId"::text=l."sourceDocumentId" WHERE l."courseId"='127';
SELECT 'VALID_SKILLS',count(*),bool_and(c.status='active' AND w.weight>0 AND w.weight<=100)
FROM course_skill_weights w JOIN competency_skills s ON s.name=w."skillName" JOIN competencies c ON c."competencyId"::text=s."competencyId"::text WHERE w."courseId"='127';
SELECT 'PRESERVED',m.status,m."reviewStatus",q.status,(SELECT count(*) FROM content_reviews WHERE "courseId"='127'),(SELECT count(*) FROM lesson_progress lp JOIN lessons l ON l."lessonId"=lp."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"='127') FROM course_meta m LEFT JOIN quizzes q ON q."courseId"=m."courseId" WHERE m."courseId"='127';
SQL
