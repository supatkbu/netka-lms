# NLG facilitator-note file-size metadata repair — 2026-11-04

## Result

Production repair completed on `nks-lms-data`. Only `content_files.fileSizeBytes` changed on the eight approved `facilitator_notes.md` rows. No file was uploaded, and no status, review, visibility, publication, course mapping, quiz, enrollment, score, or learner-progress data changed.

## Safety evidence

- Reused same-day full reporting backup already restored successfully in an isolated `--network none` PostgreSQL container: `/home/netka/backups/nlg101-course127-20261104/reporting-before.dump`.
- Fresh target-only snapshot: `/home/netka/backups/nlg-filesize-metadata-20261104T063102Z/content_files.before.jsonl`; SHA-256 `5c09e04976e3b13935588e76f0c4bb1ac3b53055d5812a4936ae431d098b0844`.
- Fresh object-stat manifest, including ETag and last-modified values: SHA-256 `540ed2c64a4b4485b87e944e10e865106a02f81e50b4fc1ce0955cfbaf1332da`.
- Dry run: guard matched 8, UPDATE 8, then ROLLBACK; all eight old sizes remained.
- Commit: locked the exact eight rows, rechecked ID + old size + storage key + filename, UPDATE rowcount=8, and asserted `to_jsonb(row) - fileSizeBytes` unchanged before COMMIT.

## Post-verification

- Eight repaired rows: visibility `facilitator_only` = 8; status `need_review` = 8; published `false` = 8.
- Full NLG storage audit: 112/112 referenced objects exist, 112/112 DB sizes match object sizes, missing=0, mismatch=0.
- Rollback source is the target snapshot above; reverse repair must use the same exact-row guards and only the recorded previous byte values.

No application deployment was required.

## Exact byte changes

| Course | Content file ID | Before | After |
|---:|---|---:|---:|
| 127 | beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc | 4847 | 4884 |
| 128 | 9ec86590-595c-5411-bbcf-30eb4410c317 | 8476 | 8518 |
| 132 | f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9 | 8755 | 8795 |
| 133 | 1d50c365-0f7d-5e4d-aa17-f760d42d0795 | 4759 | 4791 |
| 134 | d7cb2bdf-9285-540c-9a6d-120d522bffe3 | 17947 | 18044 |
| 143 | 0a1772bc-7dbb-5a70-b8e0-e13c82a33f90 | 7549 | 7581 |
| 144 | e2f0d145-d059-5e3a-8943-fbc3bb182234 | 7393 | 7425 |
| 145 | 24d68b95-3533-5f84-9a1d-84b8dc9e70fe | 7406 | 7438 |
