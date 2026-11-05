#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
minio="$(docker ps -q --filter name=netka_minio | head -n1)"
echo "ENV|$(hostname)|$(date -u +%Y-%m-%dT%H:%M:%SZ)|DB=$(docker inspect -f '{{.Name}}|{{.State.Health.Status}}' "$db")|MINIO=$(docker inspect -f '{{.Name}}|{{.State.Health.Status}}' "$minio")"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
WITH target AS (
 SELECT * FROM course_meta WHERE tag='NLG' OR lower(COALESCE("titleTh",'')) LIKE '%nlg%' OR lower(COALESCE("titleTh",'')) LIKE '%elastic%'
), agg AS (
 SELECT t."courseId",t."titleTh",t.tag,t.status::text status,t."reviewStatus"::text review,t.visibility::text visibility,COALESCE(t.version,'') version,
 (SELECT count(*) FROM chapters c WHERE c."courseId"=t."courseId") chapters,
 (SELECT count(*) FROM lessons l JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId") lessons,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId") files,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId" AND f.status='ready') ready,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId" AND f.status='need_review') need_review,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId" AND f.status='error') errors,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId" AND f.published) published,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId" AND f."contentExpiresAt" IS NOT NULL AND f."contentExpiresAt" < current_date) expired,
 (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text=f."lessonId" JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"=t."courseId" AND f."fileName"='facilitator_notes.md') facilitator_only,
 (SELECT count(*) FROM enrollments e WHERE e."courseId"=t."courseId") enrollments,
 (SELECT count(*) FROM course_skill_weights w WHERE w."courseId"=t."courseId") skills,
 (SELECT count(*) FROM course_source_links s WHERE s."courseId"=t."courseId") sources,
 (SELECT count(*) FROM content_reviews r WHERE r."courseId"=t."courseId") reviews,
 (SELECT count(*) FROM content_reviews r WHERE r."courseId"=t."courseId" AND r.status='passed') passed_reviews,
 (SELECT COALESCE(q.status::text,'none') FROM quizzes q WHERE q."courseId"=t."courseId" LIMIT 1) quiz_status,
 (SELECT COALESCE(jsonb_array_length(q.questions),0) FROM quizzes q WHERE q."courseId"=t."courseId" LIMIT 1) quiz_questions,
 (SELECT count(*) FROM question_bank_items qi WHERE qi."questionCode" LIKE regexp_replace(t."titleTh",'.*','','g')) dummy
 FROM target t
)
SELECT 'COURSE',"courseId","titleTh",tag,status,review,visibility,version,chapters,lessons,files,ready,need_review,errors,published,expired,facilitator_only,enrollments,skills,sources,reviews,passed_reviews,COALESCE(quiz_status,'none'),COALESCE(quiz_questions,0)
FROM agg ORDER BY "courseId"::int;
\echo OBJECTS
SELECT c."courseId",f."contentFileId",f."storageKey",f."fileSizeBytes",f."mimeType"
FROM course_meta c JOIN chapters ch ON ch."courseId"=c."courseId" JOIN lessons l ON l."chapterId"=ch."chapterId"::text JOIN content_files f ON f."lessonId"=l."lessonId"::text
WHERE c.tag='NLG' OR lower(COALESCE(c."titleTh",'')) LIKE '%nlg%' OR lower(COALESCE(c."titleTh",'')) LIKE '%elastic%'
ORDER BY c."courseId"::int,f."contentFileId";
SQL
