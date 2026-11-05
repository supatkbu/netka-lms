#!/usr/bin/env bash
set -euo pipefail

reporting_container="$(docker ps -q --filter name=netka_reporting-db | head -n 1)"
minio_container="$(docker ps -q --filter name=netka_minio | head -n 1)"

if [[ -z "$reporting_container" || -z "$minio_container" ]]; then
  echo "Required production containers were not found" >&2
  exit 1
fi

echo "=== COURSE ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT "courseId", "titleTh", "status", "reviewStatus",
       COALESCE("reviewerUserId", ''), COALESCE("version", ''),
       COALESCE("reviewChecklist", '')
FROM course_meta
WHERE "courseId" = '127';
SQL

echo "=== COUNTS ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT
  (SELECT count(*) FROM chapters WHERE "courseId" = '127'),
  (SELECT count(*) FROM lessons l JOIN chapters c ON c."chapterId"::text = l."chapterId" WHERE c."courseId" = '127'),
  (SELECT count(*) FROM content_files f JOIN lessons l ON l."lessonId"::text = f."lessonId" JOIN chapters c ON c."chapterId"::text = l."chapterId" WHERE c."courseId" = '127'),
  (SELECT count(*) FROM quizzes WHERE "courseId" = '127'),
  (SELECT count(*) FROM course_skill_weights WHERE "courseId" = '127'),
  (SELECT count(*) FROM course_source_links WHERE "courseId" = '127'),
  (SELECT count(*) FROM content_reviews WHERE "courseId" = '127');
SQL

echo "=== CONTENT ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT c."order", l."order", l."lessonId", l.title,
       COALESCE(f."contentFileId"::text, ''), COALESCE(f."fileName", ''),
       COALESCE(f."contentType"::text, ''), COALESCE(f.status::text, ''),
       COALESCE(f.published::text, ''), COALESCE(f."storageKey", ''),
       COALESCE(f."fileSizeBytes"::text, ''), COALESCE(f."mimeType", ''),
       COALESCE(f."videoDurationSeconds"::text, ''),
       COALESCE(f."thumbnailStorageKey", '')
FROM chapters c
JOIN lessons l ON l."chapterId" = c."chapterId"::text
LEFT JOIN content_files f ON f."lessonId" = l."lessonId"::text
WHERE c."courseId" = '127'
ORDER BY c."order", l."order", f."uploadedAt";
SQL

echo "=== QUIZ ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT "quizId", COALESCE(title, ''), COALESCE(status::text, ''),
       COALESCE(version, ''), COALESCE("reviewerUserId", ''),
       "passScore", jsonb_array_length(questions),
       COALESCE("questionsPerSet"::text, ''), COALESCE("maxAttempts"::text, '')
FROM quizzes
WHERE "courseId" = '127';
SQL

echo "=== QUESTION REVIEW ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT "questionCode", status, COALESCE("reviewedBy", ''),
       COALESCE("reviewedAt"::text, ''), COALESCE("skillId", '')
FROM question_bank_items
WHERE "questionCode" LIKE 'NLG101-%'
ORDER BY "questionCode";
SQL

echo "=== SKILLS ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT "skillName", weight FROM course_skill_weights WHERE "courseId" = '127' ORDER BY "skillName";
SQL

echo "=== SOURCES ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT "linkId", "sourceDocumentId", COALESCE("chapterId", ''),
       COALESCE("lessonId", ''), COALESCE("contentFileId", ''),
       "linkType", COALESCE(notes, '')
FROM course_source_links
WHERE "courseId" = '127'
ORDER BY "createdAt";
SQL

echo "=== REVIEWS ==="
docker exec -i "$reporting_container" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT "reviewId", "roundNumber", "submittedBy", COALESCE("reviewerId", ''),
       status, COALESCE("reviewedBy", ''), COALESCE("reviewedAt"::text, '')
FROM content_reviews
WHERE "courseId" = '127'
ORDER BY "roundNumber";
SQL

echo "=== VIDEO OBJECT STATS ==="
while IFS= read -r storage_key; do
  [[ -z "$storage_key" ]] && continue
  docker exec "$minio_container" mc stat --json "local/netka-content/$storage_key"
done < <(docker exec -i "$reporting_container" psql -U lms -d lms_reporting -At <<'SQL'
SELECT f."storageKey"
FROM content_files f
JOIN lessons l ON l."lessonId"::text = f."lessonId"
JOIN chapters c ON c."chapterId"::text = l."chapterId"
WHERE c."courseId" = '127' AND f."contentType" = 'Video'
ORDER BY l."order";
SQL
)
