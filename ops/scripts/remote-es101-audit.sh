#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
\echo === COURSE_CANDIDATES ===
SELECT "courseId",COALESCE("titleTh",''),COALESCE(tag,''),status,"reviewStatus",visibility,COALESCE("version",''),COALESCE("topics",''),COALESCE("objectives",'')
FROM course_meta
WHERE lower(COALESCE("titleTh",'')) LIKE '%elastic%' OR lower(COALESCE(tag,'')) LIKE '%es101%' OR lower(COALESCE(tag,'')) LIKE '%elastic%'
ORDER BY "courseId";
\echo === LESSON_CANDIDATES ===
SELECT c."courseId",c."titleTh",ch."chapterId",ch.title,ch."order",l."lessonId",l.title,l."order",l.type,l."isRequired",l."completionRule",l."completionThreshold"
FROM course_meta c JOIN chapters ch ON ch."courseId"=c."courseId" JOIN lessons l ON l."chapterId"=ch."chapterId"::text
WHERE lower(COALESCE(c."titleTh",'')) LIKE '%elastic%' OR lower(COALESCE(c.tag,'')) LIKE '%es101%' OR lower(COALESCE(c.tag,'')) LIKE '%elastic%'
ORDER BY c."courseId",ch."order",l."order";
\echo === FILES ===
SELECT c."courseId",l."lessonId",l.title,l."order",f."contentFileId",f."fileName",f."contentType",f.status,f.published,COALESCE(f."storageKey",''),COALESCE(f."fileSizeBytes"::text,''),COALESCE(f."mimeType",'')
FROM course_meta c JOIN chapters ch ON ch."courseId"=c."courseId" JOIN lessons l ON l."chapterId"=ch."chapterId"::text LEFT JOIN content_files f ON f."lessonId"=l."lessonId"::text
WHERE lower(COALESCE(c."titleTh",'')) LIKE '%elastic%' OR lower(COALESCE(c.tag,'')) LIKE '%es101%' OR lower(COALESCE(c.tag,'')) LIKE '%elastic%'
ORDER BY c."courseId",l."order",f."uploadedAt";
SQL
