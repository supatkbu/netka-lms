# NLG101 Production readiness audit — 2026-11-04

## Scope and authoritative environment

- Production: `https://learn.netka.internal`, SSH alias `nks-lms-data`.
- Authoritative Production course: ID `127`, short name `NLG101`, version `v2-draft`.
- Status remains `draft`; review status remains `pending`; reviewer user ID is `admin`.
- Local Docker course IDs are not Production evidence and were not used for conclusions.

## Production inventory

- 1 chapter, 7 lessons, 13 content files, 1 quiz.
- 13 content files: 7 `lesson.md`, 5 MP4 videos, 1 `facilitator_notes.md`.
- All content files remain `need_review` and `published=false`.
- Quiz ID `11eaa80c-9a0b-5eac-b947-2c7e8e8cba9a`: `draft`, `v2-draft`, pass 80%, 10 questions, 2 attempts.
- Questions Q01–Q10 are all `pending_review`; no reviewer/review time/skill ID is recorded.
- Course skill mappings: 0. Source links: 0. Content reviews: 0.

## Video v2 proof (Production MinIO compared with local authored assets)

| Lesson | ContentFile ID | Production size | Production ETag / local MD5 | Local SHA-256 |
|---|---|---:|---|---|
| 101-1 | `3ee5fa0d-7127-5f8b-98de-4d45d406af87` | 5,651,258 | `ce1232cd4db28896440d66d2d7a517fb` | `bf8fe7d2415af280b896d44f5b5cf0d1f9123b910ae5e92ef947d35ef3aa5519` |
| 101-2 | `126f2eec-624d-5b97-a278-bac411b65719` | 6,016,831 | `63be607019baac4cad732cd8571ed6d0` | `1c79ce2725cbb8379b8111a2f8c92201e84df6e7af06ab8b31471344695dc213` |
| 101-3 | `c71cfb6b-7933-510b-9ca6-68be422d0948` | 5,255,209 | `a63d25d279dd0fa4c7494eb62a75e251` | `a9a7ce3cb4c24bece70b498ea448a7beca88636719ac96b7beb70841a5d8e680` |
| 101-4 | `6d2c4200-95d0-5fbd-a267-3449ac4dacee` | 5,308,717 | `b49487d4776afc8fbf2dd30ec2fef1c1` | `a2af91111ac984f5ff3a4b20b7b797b112c36409a3111e80599d0b72bbdc7851` |
| 101-5 | `703b94d9-722d-5d3e-b708-055d7809a236` | 4,985,436 | `6ae308f8dd14a3592b48a9b8a4dcaf66` | `aef3e09a41fa216a97a3f80a6e80de1eb92bab9e545e92dbc5125e652719f473` |

Every Production ETag equals the local v2 MD5 and every size matches byte-for-byte. No upload or object replacement was required.

## Browser verification

- Admin Draft Preview opened Production course 127.
- 101-1 video loaded and played with audio. The slide diagram “NLG รวมข้อมูลไว้ที่ศูนย์กลาง” rendered visibly.
- Preview showed viewed progress at 15%; the lesson was not completed.
- Lessons 101-2 through 101-5 and later items remained locked by the course sequential rule. No completion, score, progress override, or rule bypass was performed, so their playback is not claimed as browser-verified.
- Production `lesson.md` objects for 101-1 through 101-5 and 101-R match the staged authored files by ETag/MD5. Embedded diagrams are present in Production storage, but only 101-1 received direct visual confirmation.

## Release-gate assessment

Release is not ready and Publish must remain blocked:

1. Independent reviewer/release authorization is incomplete; the operator did not self-approve.
2. Quiz and all 10 questions are still pending review.
3. Skill mappings are absent. Staged `code_mapping.csv` maps course/lesson codes only; it does not define an approved Production skill name and weight, so no mapping was invented.
4. Source links are absent. Authored lessons contain source codes (including MET/NTS/MAN260/SLIDE/RES-A), but no verified mapping from those codes to existing Production `sourceDocumentId` rows was established, so no relation was invented.
5. Four videos remain unverified in the learner browser because the sequential rule correctly locks them until prior completion.

## Changes and preservation

- Initial media verification made no Production change. A later authorized readiness remediation added only the source/skill metadata listed below; no MinIO object was changed.
- No upload was performed because all five Production videos already equal the v2 assets.
- Course status, review state, quiz, scores, learner progress, consents, and Publish state were preserved.

## Authorized readiness remediation

Before the metadata change, a full Production reporting dump was created. It was then copied to durable backup storage on the Production data host and restored into a throwaway PostgreSQL container started with `--network none`; the restored target counts and Course 127 pre-change state were verified before the container was removed.

- Durable backup: `/home/netka/backups/nlg101-course127-20261104/reporting-before.dump`
- Backup SHA-256: `88e469274a8bb0369df83c51aa2e5e58eb18de14ffbee14a36cbf5cc986b917f`
- Isolated restored counts: `course_meta=50`, `source_documents=383`, `course_source_links=0`, `course_skill_weights=190`; restored Course 127 was `draft/pending` with zero source/skill rows.
- Course remains `draft`; review remains `pending`; `content_reviews` remains 0.
- Added active taxonomy mapping `NLG` = 100. The active skill ID is `b260f9d0-f2f7-423d-a9bc-24070c1b2659`; the global total for this skill is now exactly 100.
- Added five safe, current source links (`cataloged`, `isLatestVersion=true`, `containsSensitiveData=false`):
  - MAN260 v2.6.0: source `2e10e668-86b0-44bd-941d-92bd9dd00986`, link `24ba7c6d-8b23-4a47-801c-ee4cf586fe80`.
  - NLG Slide Training v1.0.0: source `085e707e-9e77-43f9-9400-46a97735a185`, link `98559f5a-5ea2-4852-b727-23cf55930c5b`.
  - Metric Log Support: source `cc1cee63-4c6d-4eed-a62a-e8211bca0c1a`, link `17e40f8b-48a4-4dab-86b5-5a726b4ae6da`.
  - NTS4003.1 Manual v2.1.0: source `762fba54-8164-4472-8597-608e0bbb8fbf`, link `9ac4f80b-9da0-4d69-8187-1404ff94ed24`.
  - NLG Data Dictionary v2.1.0: source `de64afc5-a7b3-4f5c-a2bc-4bac750f04cc`, link `b6c90b9a-e3d3-46f1-af8e-e95af132aa73`.

The newly cataloged MAN260 row points to the exact authored local source file under `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\_from_Z\OVA Official\Support Documents\Documents`; size 19,531,704 bytes, SHA-256 `C9D1EC9692D20D6600913481FB188D1F7E87986D036FA88B3A21AF6FBA51F4F5`. This is catalog metadata (`sourcePath`), not a claim that the Windows source file is stored on the Linux Production host.

## Independent-QA remediation

- QA found Q08 ambiguous because “login/default port” could mean the browser host mapping `443` or the NLG Galaxy service port `3000`.
- The staged authored quiz JSON and both Production representations (`question_bank_items` and `quizzes.questions`) now explicitly ask for the service port shown in the Installation Guide URL, not the compose host-port mapping.
- Choices and `correctIndex=0` were preserved; the explanation now notes that deployments may map `443->3000`.
- Q08 remains `pending_review`; no review approval, attempt, score, or historical result was changed.
- Durable Q08 pre-change snapshot: `/home/netka/backups/nlg101-course127-20261104/q08-before.jsonl`, SHA-256 `e6f1c24258b64445ebf8bc8d3206a567d90a3c9f95b64409553a6c0b408033e1`.

## Remaining source-accessibility limitation

The five links pass the current schema validation (`VALID_SOURCE_LINKS=5/true`) and the NLG mapping passes the active-taxonomy validation (`VALID_SKILLS=1/true`). However, these source records are still `cataloged` with Windows-local `sourcePath` values, not uploaded Production MinIO objects. QA also identified authored codes not yet linked: IG280, SO217, RES-A and RES-B. Uploading the exact nine internal manuals/presentations/research files to Production MinIO was blocked by the execution policy because the user had not explicitly authorized that exact internal payload and destination. No workaround or partial upload was attempted.
