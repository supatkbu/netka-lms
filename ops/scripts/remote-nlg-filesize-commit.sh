#!/usr/bin/env bash
set -euo pipefail
backup=/home/netka/backups/nlg-filesize-metadata-20261104T063102Z
rdb=$(docker ps -q --filter name=netka_reporting-db | sed -n '1p')
minio=$(docker ps -q --filter name=netka_minio | sed -n '1p')

# Race guard: object size and ETag must still match the fresh pre-change manifest.
tail -n +2 "$backup/targets.csv" | while IFS=, read -r cid fid old new key; do
  stat=$(docker exec "$minio" mc stat --json "nkslocal/netka-content/$key")
  size=$(sed -n 's/.*"size":[[:space:]]*\([0-9][0-9]*\).*/\1/p' <<<"$stat" | head -n1)
  etag=$(sed -n 's/.*"etag":"\([^"]*\)".*/\1/p' <<<"$stat" | head -n1)
  expected_etag=$(awk -F'|' -v id="$fid" '$2==id {print $5}' "$backup/object-stat.before.txt")
  [[ "$size" = "$new" && -n "$etag" && "$etag" = "$expected_etag" ]]
done

cat >"$backup/commit.sql" <<'SQL'
BEGIN;
CREATE TEMP TABLE repair(content_id text, old_bytes bigint, new_bytes bigint, storage_key text) ON COMMIT DROP;
INSERT INTO repair VALUES
('beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc',4847,4884,'7cbe7e21-327f-5683-a438-6bbc5bd850dc/beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc-facilitator_notes.md'),
('9ec86590-595c-5411-bbcf-30eb4410c317',8476,8518,'d636e2db-e7f9-59da-9ebd-37d10aa618e2/9ec86590-595c-5411-bbcf-30eb4410c317-facilitator_notes.md'),
('f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9',8755,8795,'acc6f0db-b8f4-5928-ab82-03980d8b476a/f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9-facilitator_notes.md'),
('1d50c365-0f7d-5e4d-aa17-f760d42d0795',4759,4791,'a850395f-da89-505c-936d-2a9c5b0a71f4/1d50c365-0f7d-5e4d-aa17-f760d42d0795-facilitator_notes.md'),
('d7cb2bdf-9285-540c-9a6d-120d522bffe3',17947,18044,'f39e3b4c-e6e0-5e31-94e4-913573841174/d7cb2bdf-9285-540c-9a6d-120d522bffe3-facilitator_notes.md'),
('0a1772bc-7dbb-5a70-b8e0-e13c82a33f90',7549,7581,'7a8c97bb-e51b-5a33-b7b8-51e9d033e463/0a1772bc-7dbb-5a70-b8e0-e13c82a33f90-facilitator_notes.md'),
('e2f0d145-d059-5e3a-8943-fbc3bb182234',7393,7425,'4b31d95c-f2ca-5e9b-b63f-a59a554cd361/e2f0d145-d059-5e3a-8943-fbc3bb182234-facilitator_notes.md'),
('24d68b95-3533-5f84-9a1d-84b8dc9e70fe',7406,7438,'6c0e7a4e-94ce-50e0-b732-eb954788f092/24d68b95-3533-5f84-9a1d-84b8dc9e70fe-facilitator_notes.md');
CREATE TEMP TABLE invariant_before AS
SELECT f."contentFileId"::text id, to_jsonb(f)-'fileSizeBytes' invariant
FROM content_files f JOIN repair r ON r.content_id=f."contentFileId"::text
WHERE r.old_bytes=f."fileSizeBytes" AND r.storage_key=f."storageKey" AND f."fileName"='facilitator_notes.md';
DO $$ DECLARE n int; BEGIN
  PERFORM 1 FROM content_files f JOIN repair r ON r.content_id=f."contentFileId"::text
    WHERE r.old_bytes=f."fileSizeBytes" AND r.storage_key=f."storageKey" AND f."fileName"='facilitator_notes.md' FOR UPDATE OF f;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n <> 8 THEN RAISE EXCEPTION 'locked %, expected 8',n; END IF;
  UPDATE content_files f SET "fileSizeBytes"=r.new_bytes FROM repair r
    WHERE f."contentFileId"::text=r.content_id AND f."fileSizeBytes"=r.old_bytes AND f."storageKey"=r.storage_key AND f."fileName"='facilitator_notes.md';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n <> 8 THEN RAISE EXCEPTION 'updated %, expected 8',n; END IF;
  SELECT count(*) INTO n FROM invariant_before b JOIN content_files f ON f."contentFileId"::text=b.id WHERE (to_jsonb(f)-'fileSizeBytes') IS DISTINCT FROM b.invariant;
  IF n <> 0 THEN RAISE EXCEPTION 'non-size fields changed on % rows',n; END IF;
END $$;
SELECT 'post_tx',count(*),count(*) FILTER (WHERE f."visibility"='facilitator_only'),count(*) FILTER (WHERE f.status='need_review'),count(*) FILTER (WHERE NOT f.published)
FROM content_files f JOIN repair r ON r.content_id=f."contentFileId"::text AND r.new_bytes=f."fileSizeBytes" AND r.storage_key=f."storageKey";
COMMIT;
SQL

docker exec -i "$rdb" psql -v ON_ERROR_STOP=1 -U lms -d lms_reporting <"$backup/commit.sql" | tee "$backup/commit-result.txt"
sha256sum "$backup/commit.sql" "$backup/commit-result.txt" >>"$backup/SHA256SUMS"
chmod 600 "$backup/commit.sql" "$backup/commit-result.txt" "$backup/SHA256SUMS"

echo POST_ROWS
docker exec "$rdb" psql -U lms -d lms_reporting -At -F '|' -c "SELECT f.\"contentFileId\",f.\"fileSizeBytes\",f.\"visibility\"::text,f.status::text,f.published::text FROM content_files f WHERE f.\"contentFileId\"::text IN (SELECT content_id FROM (VALUES ('beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc'),('9ec86590-595c-5411-bbcf-30eb4410c317'),('f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9'),('1d50c365-0f7d-5e4d-aa17-f760d42d0795'),('d7cb2bdf-9285-540c-9a6d-120d522bffe3'),('0a1772bc-7dbb-5a70-b8e0-e13c82a33f90'),('e2f0d145-d059-5e3a-8943-fbc3bb182234'),('24d68b95-3533-5f84-9a1d-84b8dc9e70fe')) v(content_id)) ORDER BY f.\"contentFileId\";"
