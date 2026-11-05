#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump_in="/tmp/nlg101-course127-before-${stamp}.dump"
dump_host="/tmp/nlg101-course127-before-${stamp}.dump"
testdb="nlg101_restore_${stamp//[^0-9]/}"

docker exec "$db" pg_dump -U lms -d lms_reporting -Fc -f "$dump_in"
docker exec "$db" pg_restore --list "$dump_in" >/dev/null
docker exec "$db" createdb -U lms "$testdb"
cleanup() { docker exec "$db" dropdb -U lms --if-exists "$testdb" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker exec "$db" pg_restore -U lms -d "$testdb" --no-owner --no-privileges "$dump_in"
live_count="$(docker exec "$db" psql -U lms -d lms_reporting -Atc 'SELECT count(*) FROM course_meta')"
restored_count="$(docker exec "$db" psql -U lms -d "$testdb" -Atc 'SELECT count(*) FROM course_meta')"
test "$live_count" = "$restored_count"
docker cp "$db:$dump_in" "$dump_host" >/dev/null

docker exec -i "$db" psql -v ON_ERROR_STOP=1 -U lms -d lms_reporting -P pager=off <<'SQL'
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM course_meta WHERE "courseId"='127' AND status='draft') THEN
    RAISE EXCEPTION 'Course 127 is missing or no longer draft';
  END IF;
  IF EXISTS (SELECT 1 FROM course_skill_weights WHERE "courseId"='127') THEN
    RAISE EXCEPTION 'Course 127 skill mapping changed concurrently';
  END IF;
  IF EXISTS (SELECT 1 FROM course_source_links WHERE "courseId"='127') THEN
    RAISE EXCEPTION 'Course 127 source links changed concurrently';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM competencies c JOIN competency_skills s ON s."competencyId"::text=c."competencyId"::text
    WHERE c.status='active' AND s.name='NLG'
  ) THEN RAISE EXCEPTION 'Active NLG taxonomy skill not found'; END IF;
  IF COALESCE((SELECT sum(weight) FROM course_skill_weights WHERE "skillName"='NLG'),0) <> 0 THEN
    RAISE EXCEPTION 'NLG skill total changed from expected zero';
  END IF;
END $$;

INSERT INTO source_documents
("sourceDocumentId","productId",category,title,"fileName",version,language,"fileType","fileSizeBytes","sourcePath",status,"isLatestVersion","containsSensitiveData","addedBy","createdAt")
SELECT '2e10e668-86b0-44bd-941d-92bd9dd00986','NLG','Manual','NLG Manual v2.6.0','NLG_Manual_v2.6.0 - Copy.pdf','2.6.0','EN','pdf',19531704,'_from_Z/OVA Official/Support Documents/Documents/NLG_Manual_v2.6.0 - Copy.pdf','cataloged',true,false,'codex-nlg101-remediation',now()
WHERE NOT EXISTS (SELECT 1 FROM source_documents WHERE "fileName"='NLG_Manual_v2.6.0 - Copy.pdf');

INSERT INTO course_source_links ("linkId","sourceDocumentId","courseId","linkType",notes,"createdAt") VALUES
('24ba7c6d-8b23-4a47-801c-ee4cf586fe80','2e10e668-86b0-44bd-941d-92bd9dd00986','127','primary_reference','MAN260 — exact authored source for lessons 101-1 through 101-4; local SHA-256 C9D1EC9692D20D6600913481FB188D1F7E87986D036FA88B3A21AF6FBA51F4F5',now()),
('98559f5a-5ea2-4852-b727-23cf55930c5b','085e707e-9e77-43f9-9400-46a97735a185','127','primary_reference','SLIDE — exact authored source NLG_Slide training_V.1.0.0.pptx used in lessons 101-1 through 101-5',now()),
('17e40f8b-48a4-4dab-86b5-5a726b4ae6da','cc1cee63-4c6d-4eed-a62a-e8211bca0c1a','127','primary_reference','MET — exact authored source NLG_Metric_Log_Support_Document.pdf used in lessons 101-1 and 101-5',now()),
('9ac4f80b-9da0-4d69-8187-1404ff94ed24','762fba54-8164-4472-8597-608e0bbb8fbf','127','primary_reference','NTS — exact authored source NTS4003.1-2560_Manual_TH_v2.1.0.docx used in lesson 101-1',now()),
('b6c90b9a-e3d3-46f1-af8e-e95af132aa73','de64afc5-a7b3-4f5c-a2bc-4bac750f04cc','127','supplementary','RES-B — Data Dictionary v2.1.0 evidence used for the architecture/data-model context in lesson 101-5',now());

INSERT INTO course_skill_weights (id,"courseId","skillName",weight)
VALUES ('ed4243a1-bf8a-4d98-b189-4757626e36ef','127','NLG',100);
COMMIT;

SELECT "courseId","skillName",weight FROM course_skill_weights WHERE "courseId"='127';
SELECT l."linkId",l."sourceDocumentId",d."fileName",d.status,d."isLatestVersion",d."containsSensitiveData",l."linkType"
FROM course_source_links l JOIN source_documents d ON d."sourceDocumentId"=l."sourceDocumentId"
WHERE l."courseId"='127' ORDER BY d."fileName";
SELECT "courseId",status,"reviewStatus",COALESCE("reviewedBy",''),COALESCE("reviewedAt"::text,'') FROM course_meta WHERE "courseId"='127';
SQL

echo "BACKUP_HOST=$dump_host"
echo "RESTORE_TEST_DB=$testdb"
echo "COURSE_META_COUNT=$live_count"
