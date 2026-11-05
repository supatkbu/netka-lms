#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
minio="$(docker ps -q --filter name=netka_minio | head -n1)"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT 'COURSE',"courseId","titleTh",tag,status,"reviewStatus",visibility,version FROM course_meta WHERE "courseId"='128';
SELECT 'CHAPTER',"chapterId",title,"order" FROM chapters WHERE "courseId"='128' ORDER BY "order";
SELECT 'LESSON',l."lessonId",l."chapterId",l.title,l."order",l.type,l."completionRule",l."completionThreshold"
FROM lessons l JOIN chapters c ON c."chapterId"::text=l."chapterId" WHERE c."courseId"='128' AND l.title LIKE 'ES101-2%';
SELECT 'FILE',f."contentFileId",f."fileName",f."contentType",f.status,f.published,f."storageKey",f."fileSizeBytes",f."mimeType"
FROM content_files f WHERE f."lessonId"='59f326a6-3038-594a-83f7-b7868bbe4d5d' ORDER BY f."uploadedAt";
SELECT 'ENROLLMENTS',count(*) FROM enrollments WHERE "courseId"='128';
SQL
while IFS= read -r key; do docker exec "$minio" mc stat --json "nkslocal/netka-content/$key"; done < <(docker exec "$db" psql -U lms -d lms_reporting -Atc "SELECT \"storageKey\" FROM content_files WHERE \"lessonId\"='59f326a6-3038-594a-83f7-b7868bbe4d5d' ORDER BY \"uploadedAt\"")
