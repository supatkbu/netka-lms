#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
SELECT column_name,data_type FROM information_schema.columns WHERE table_name='question_bank_items' ORDER BY ordinal_position;
SELECT "questionCode","questionText",choices::text,"correctIndex",explanation,status,COALESCE("reviewedBy",''),COALESCE("reviewedAt"::text,'') FROM question_bank_items WHERE "questionCode"='NLG101-Q08';
SELECT elem::text FROM quizzes q CROSS JOIN LATERAL jsonb_array_elements(q.questions) elem WHERE q."courseId"='127' AND elem->>'questionCode'='NLG101-Q08';
SELECT count(*) FROM quiz_attempts WHERE "quizId"=(SELECT "quizId" FROM quizzes WHERE "courseId"='127');
SQL
