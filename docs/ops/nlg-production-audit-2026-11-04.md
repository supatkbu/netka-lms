# NLG Production read-only audit — 2026-11-04

Environment: `nks-lms-data`, captured `2026-11-04T04:58:25Z`. Reporting DB and MinIO containers were healthy. This audit did not mutate data, publish, enroll, or alter learner progress.

## Outcome

- Expected curriculum: 20 course codes from `LMS_Import/courses.json`.
- Present in Production reporting catalog: 18 courses, IDs 127–137 and 139–145.
- Not present: `NLG-VP217` and `NLG241`. The numeric gap at 138 is not treated as proof of either code.
- All 18 are `draft / pending review / public / v2-draft`; none is release-ready.
- 93 lessons and 112 content-file rows. All 112 are `need_review`; ready=0, published=0, error=0, expired=0.
- All quizzes are draft: 15 courses have 10 questions, certification courses NLG401–403 have 20 each.
- Course 127/NLG101 alone has 1 skill weight and 5 source links. The other 17 have no skill/source links.
- Content reviews: 0 across all courses; passed reviews: 0.
- Enrollments exist on Course127 (1) and Courses128,132–134,143–145 (1 each); this does not make draft content released.
- MinIO object stat: 112/112 keys exist. 104 match DB file-size metadata; 8 objects exist but size metadata differs (Courses 127,128,132,133,134,143,144,145). These require metadata reconciliation before release.
- No additional legacy NLG course was returned by the broad Production catalog query (tag NLG, title containing NLG or Elasticsearch).
- Direct Moodle `mdl_course` verification returned the same 18 shortnames and no row for `NLG-VP217` or `NLG241`; `course_meta` also has no row for ID 138, Version Pack, or Logstash. Therefore both expected codes are not imported into Moodle and are not present in the reporting catalog.

## Crosswalk

| Code | Prod ID | Lessons | Files | Release status |
|---|---:|---:|---:|---|
| NLG101 | 127 | 7 | 13 | draft, pending; 13 need_review |
| ES101 | 128 | 8 | 15 | draft, pending; 15 need_review |
| NLG201 | 129 | 6 | 6 | draft, pending; 6 need_review |
| NLG211 | 130 | 5 | 5 | draft, pending; 5 need_review |
| NLG212 | 131 | 8 | 8 | draft, pending; 8 need_review |
| NLG221 | 132 | 5 | 6 | draft, pending; 6 need_review |
| NLG222 | 133 | 4 | 5 | draft, pending; 5 need_review |
| NLG301 | 134 | 8 | 9 | draft, pending; 9 need_review |
| NLG302 | 135 | 4 | 4 | draft, pending; 4 need_review |
| NLG303 | 136 | 3 | 3 | draft, pending; 3 need_review |
| NLG231 | 137 | 6 | 6 | draft, pending; 6 need_review |
| NLG-VP217 | — | — | — | not present in Production catalog |
| NLGD-MDES | 139 | 5 | 5 | draft, pending; 5 need_review |
| NLGD-NTA | 140 | 5 | 5 | draft, pending; 5 need_review |
| NLGD-NTS | 141 | 5 | 5 | draft, pending; 5 need_review |
| NLGD-SAAS | 142 | 5 | 5 | draft, pending; 5 need_review |
| NLG401 | 143 | 3 | 4 | draft, pending; 4 need_review |
| NLG402 | 144 | 3 | 4 | draft, pending; 4 need_review |
| NLG403 | 145 | 3 | 4 | draft, pending; 4 need_review |
| NLG241 | — | — | — | not present in Production catalog |

## Readiness decision

Platform storage is reachable and every referenced object exists, but the NLG curriculum is **not ready to open for real use**: all courses and quizzes remain draft, every content file awaits review, no course has a passed content review, 17 courses lack source/skill mappings, two expected courses are absent, and eight file-size metadata records differ from the stored objects.

Evidence scripts: `remote-nlg-all-audit.sh`, `remote-nlg-storage-audit.sh`. Raw learner identities and source payloads were not exported.

## Stored-object size metadata differences

All eight are `facilitator_notes.md`; the object exists but the DB byte count is stale.

**Resolved 2026-11-04:** the eight `fileSizeBytes` values were repaired with exact-row guards. Post-check is now 112/112 objects present and 112/112 sizes matching. Visibility remains `facilitator_only`, status remains `need_review`, and published remains `false` for all eight rows. See `nlg-filesize-metadata-repair-2026-11-04.md`.

| Course | Content file ID | DB bytes | Object bytes |
|---:|---|---:|---:|
| 127 | beaf4a98-7c8a-55ca-b6bd-9623a8fb68dc | 4847 | 4884 |
| 128 | 9ec86590-595c-5411-bbcf-30eb4410c317 | 8476 | 8518 |
| 132 | f26da59b-cc0d-5ef1-a0a4-9a70e379f4c9 | 8755 | 8795 |
| 133 | 1d50c365-0f7d-5e4d-aa17-f760d42d0795 | 4759 | 4791 |
| 134 | d7cb2bdf-9285-540c-9a6d-120d522bffe3 | 17947 | 18044 |
| 143 | 0a1772bc-7dbb-5a70-b8e0-e13c82a33f90 | 7549 | 7581 |
| 144 | e2f0d145-d059-5e3a-8943-fbc3bb182234 | 7393 | 7425 |
| 145 | 24d68b95-3533-5f84-9a1d-84b8dc9e70fe | 7406 | 7438 |
