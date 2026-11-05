#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
backup_dir="$HOME/backups/nlg101-course127-20261104"
mkdir -p "$backup_dir"
docker exec "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -Atc "SELECT row_to_json(q) FROM question_bank_items q WHERE \"questionCode\"='NLG101-Q08'; SELECT elem FROM quizzes z CROSS JOIN LATERAL jsonb_array_elements(z.questions) elem WHERE z.\"courseId\"='127' AND elem->>'questionCode'='NLG101-Q08';" > "$backup_dir/q08-before.jsonl"
sha256sum "$backup_dir/q08-before.jsonl" > "$backup_dir/q08-before.jsonl.sha256"
docker exec -i "$db" psql -v ON_ERROR_STOP=1 -U lms -d lms_reporting -P pager=off <<'SQL'
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM course_meta WHERE "courseId"='127' AND status='draft' AND "reviewStatus"='pending') THEN RAISE EXCEPTION 'Course review state changed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM question_bank_items WHERE "questionCode"='NLG101-Q08' AND status='pending_review' AND COALESCE("reviewedBy",'')='' AND md5("questionText")='d3eac9551b2231f5e6b5e965ededfb74' AND md5(explanation)='5675ebae3596c7e6850b9bf1587f8dd4') THEN RAISE EXCEPTION 'Q08 changed concurrently'; END IF;
END $$;
UPDATE question_bank_items
SET "questionText"='ในตัวอย่าง URL ของ Installation Guide รุ่นฐาน 2.8.0 ที่เขียนเป็น http://service-ip:<port> คู่มือระบุพอร์ต service ของ NLG Galaxy เป็นพอร์ตใด (ไม่ใช่ host-port mapping ของ compose ที่อาจต่างกัน)',
    explanation='ตัวอย่างคู่มือระบุ service port 3000; deployment จริงต้องตรวจ host mapping เช่น 443->3000',
    "updatedAt"=now()
WHERE "questionCode"='NLG101-Q08';
UPDATE quizzes q
SET questions=(SELECT jsonb_agg(CASE WHEN elem->>'questionCode'='NLG101-Q08' THEN jsonb_set(jsonb_set(elem,'{questionText}',to_jsonb('ในตัวอย่าง URL ของ Installation Guide รุ่นฐาน 2.8.0 ที่เขียนเป็น http://service-ip:<port> คู่มือระบุพอร์ต service ของ NLG Galaxy เป็นพอร์ตใด (ไม่ใช่ host-port mapping ของ compose ที่อาจต่างกัน)'::text)),'{explanation}',to_jsonb('ตัวอย่างคู่มือระบุ service port 3000; deployment จริงต้องตรวจ host mapping เช่น 443->3000'::text)) ELSE elem END ORDER BY ord) FROM jsonb_array_elements(q.questions) WITH ORDINALITY a(elem,ord))
WHERE q."courseId"='127';
COMMIT;
SELECT "questionCode","questionText","correctIndex",explanation,status,COALESCE("reviewedBy",'') FROM question_bank_items WHERE "questionCode"='NLG101-Q08';
SELECT elem->>'questionText',elem->>'explanation',elem->>'correctIndex' FROM quizzes q CROSS JOIN LATERAL jsonb_array_elements(q.questions) elem WHERE q."courseId"='127' AND elem->>'questionCode'='NLG101-Q08';
SQL
cat "$backup_dir/q08-before.jsonl.sha256"
