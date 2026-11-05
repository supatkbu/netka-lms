#!/usr/bin/env bash
set -euo pipefail
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup="$HOME/backups/nlg-filesize-metadata-$stamp"
mkdir -p "$backup"
chmod 700 "$backup"
rdb=$(docker ps -q --filter name=netka_reporting-db | sed -n '1p')
minio=$(docker ps -q --filter name=netka_minio | sed -n '1p')

cat >"$backup/targets.csv" <<'EOF'
courseId,contentFileId,oldBytes,newBytes,storageKey
127,beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc,4847,4884,7cbe7e21-327f-5683-a438-6bbc5bd850dc/beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc-facilitator_notes.md
128,9ec86590-595c-5411-bbcf-30eb4410c317,8476,8518,d636e2db-e7f9-59da-9ebd-37d10aa618e2/9ec86590-595c-5411-bbcf-30eb4410c317-facilitator_notes.md
132,f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9,8755,8795,acc6f0db-b8f4-5928-ab82-03980d8b476a/f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9-facilitator_notes.md
133,1d50c365-0f7d-5e4d-aa17-f760d42d0795,4759,4791,a850395f-da89-505c-936d-2a9c5b0a71f4/1d50c365-0f7d-5e4d-aa17-f760d42d0795-facilitator_notes.md
134,d7cb2bdf-9285-540c-9a6d-120d522bffe3,17947,18044,f39e3b4c-e6e0-5e31-94e4-913573841174/d7cb2bdf-9285-540c-9a6d-120d522bffe3-facilitator_notes.md
143,0a1772bc-7dbb-5a70-b8e0-e13c82a33f90,7549,7581,7a8c97bb-e51b-5a33-b7b8-51e9d033e463/0a1772bc-7dbb-5a70-b8e0-e13c82a33f90-facilitator_notes.md
144,e2f0d145-d059-5e3a-8943-fbc3bb182234,7393,7425,4b31d95c-f2ca-5e9b-b63f-a59a554cd361/e2f0d145-d059-5e3a-8943-fbc3bb182234-facilitator_notes.md
145,24d68b95-3533-5f84-9a1d-84b8dc9e70fe,7406,7438,6c0e7a4e-94ce-50e0-b732-eb954788f092/24d68b95-3533-5f84-9a1d-84b8dc9e70fe-facilitator_notes.md
EOF

ids="'beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc','9ec86590-595c-5411-bbcf-30eb4410c317','f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9','1d50c365-0f7d-5e4d-aa17-f760d42d0795','d7cb2bdf-9285-540c-9a6d-120d522bffe3','0a1772bc-7dbb-5a70-b8e0-e13c82a33f90','e2f0d145-d059-5e3a-8943-fbc3bb182234','24d68b95-3533-5f84-9a1d-84b8dc9e70fe'"
docker exec "$rdb" psql -U lms -d lms_reporting -At -c "SELECT row_to_json(f) FROM content_files f WHERE f.\"contentFileId\" IN ($ids) ORDER BY f.\"contentFileId\"" >"$backup/content_files.before.jsonl"
[[ $(wc -l <"$backup/content_files.before.jsonl") -eq 8 ]]

printf 'courseId|contentFileId|dbBytes|objectBytes|etag|lastModified|visibility|status|published\n' >"$backup/object-stat.before.txt"
tail -n +2 "$backup/targets.csv" | while IFS=, read -r cid fid old new key; do
  stat=$(docker exec "$minio" mc stat --json "nkslocal/netka-content/$key")
  size=$(sed -n 's/.*"size":[[:space:]]*\([0-9][0-9]*\).*/\1/p' <<<"$stat" | head -n1)
  etag=$(sed -n 's/.*"etag":"\([^"]*\)".*/\1/p' <<<"$stat" | head -n1)
  modified=$(sed -n 's/.*"lastModified":"\([^"]*\)".*/\1/p' <<<"$stat" | head -n1)
  [[ "$size" = "$new" ]]
  row=$(docker exec "$rdb" psql -U lms -d lms_reporting -At -F '|' -c "SELECT \"visibility\"::text,status::text,published::text FROM content_files WHERE \"contentFileId\"='$fid' AND \"fileSizeBytes\"=$old AND \"storageKey\"='$key' AND \"fileName\"='facilitator_notes.md';")
  [[ -n "$row" ]]
  printf '%s|%s|%s|%s|%s|%s|%s\n' "$cid" "$fid" "$old" "$size" "$etag" "$modified" "$row" >>"$backup/object-stat.before.txt"
done

cat >"$backup/update.sql" <<'SQL'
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
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM content_files f JOIN repair r ON r.content_id=f."contentFileId"::text AND r.old_bytes=f."fileSizeBytes" AND r.storage_key=f."storageKey" WHERE f."fileName"='facilitator_notes.md';
  IF n <> 8 THEN RAISE EXCEPTION 'guard matched %, expected 8',n; END IF;
END $$;
UPDATE content_files f SET "fileSizeBytes"=r.new_bytes FROM repair r
WHERE f."contentFileId"::text=r.content_id AND f."fileSizeBytes"=r.old_bytes AND f."storageKey"=r.storage_key AND f."fileName"='facilitator_notes.md';
SELECT 'updated',count(*) FROM content_files f JOIN repair r ON r.content_id=f."contentFileId"::text AND r.new_bytes=f."fileSizeBytes" AND r.storage_key=f."storageKey";
ROLLBACK;
SQL

docker exec -i "$rdb" psql -v ON_ERROR_STOP=1 -U lms -d lms_reporting <"$backup/update.sql" >"$backup/dry-run.txt"
docker exec "$rdb" psql -U lms -d lms_reporting -At -c "SELECT count(*) FROM content_files f JOIN (VALUES ('beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc',4847),('9ec86590-595c-5411-bbcf-30eb4410c317',8476),('f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9',8755),('1d50c365-0f7d-5e4d-aa17-f760d42d0795',4759),('d7cb2bdf-9285-540c-9a6d-120d522bffe3',17947),('0a1772bc-7dbb-5a70-b8e0-e13c82a33f90',7549),('e2f0d145-d059-5e3a-8943-fbc3bb182234',7393),('24d68b95-3533-5f84-9a1d-84b8dc9e70fe',7406)) v(id,bytes) ON f.\"contentFileId\"::text=v.id AND f.\"fileSizeBytes\"=v.bytes;" >"$backup/rollback-oldsize-count.txt"
sha256sum "$backup"/* >"$backup/SHA256SUMS"
chmod 600 "$backup"/*
echo "BACKUP=$backup"
cat "$backup/dry-run.txt"
echo -n 'ROLLBACK_OLDSIZE_COUNT='; cat "$backup/rollback-oldsize-count.txt"
sha256sum "$backup/content_files.before.jsonl" "$backup/object-stat.before.txt" "$backup/update.sql"
