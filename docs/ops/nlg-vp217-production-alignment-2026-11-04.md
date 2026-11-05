# Course146 NLG-VP217 — production draft alignment applied

Date: 2026-11-04. Scope: only existing NLG-VP217 draft course146; no application deployment or Moodle write. Main staged/checked content; importer performed guarded storage/reporting update. Course147 untouched.

## Applied and read back

- Existing five lesson UUIDs and six ContentFile UUIDs retained; order and minutes120/150/90/30/300 unchanged (690minutes / 11h30 estimated).
- VP-3 title now `VP-3 วางแผนอัปเกรด NLG จาก v2.16.0 ไป v2.17.0`; VP-R title now `VP-R สรุปทบทวน NLG Version Pack v2.17`.
- Five standalone rendered HTMLs replaced the active file mappings. Old keys/objects were not overwritten or deleted.
- Old consolidated PDF active mapping replaced with `NLG-VP217_Version_Aligned_Draft_TH.pdf`,32pages,1,014,572bytes; SHA256 `7f8dd2347d8cff09c0f5f4a76914881d2b1ddee4b38d16d34586e959d62a90a4`. This reviewer PDF remains facilitator_only; outdated PDF no longer active in Course146.
- Course version `v2.17-aligned-draft-20261104`; status=draft,reviewStatus=pending,reviewer/reviewedBy unset. Chapter/course/file descriptions disclose source-version limits and missing Lab/independent review. All six files need_review,published=false,isFreePreview=false. No review approval or publication.
- Existing Draft quiz unchanged byte-for-byte in database snapshot:10questions,questionsPerSet10,passScore80,maxAttempts2. Course reviewComment and VP-R disclose that these original questions cover IG280 basics/safety, not complete v2.17 upgrade competence. No questions authored or silently substituted.
- Source references retained in authored text: IG280=InstallationGuidev2.8.0; TR217=Transfer slides71–78; RN217=ReleaseNote pages1–2; REV217=version alignment review. No raw confidential source upload or new source_documents/course_source_links rows; source-link count stays0. Text references are not claims that source files are accessible through LMS.
- Final SQL confirms Moodle146=NLG-VP217 visible0 and147=NLG241 visible0. Enrollments for146/147=0. Anonymous Course146 endpoint returns307 to login. Authenticated production browser preview NOT_TESTED; user browser untouched.

## Content QA handoff

Importer read corrected VP3/VP-R and base/Lab caveats, requested additional corrections to old2.18 target wording and XFS/95% objective, then received finalized assets. Final VP1 explicitly marks XFS/95% unconfirmed for2.17. Parent visually verified32PDFpages and HTML diagrams. Importer independently checked PDF32pages/planning2.16→2.17 and rendered page17 (legible tables, safety/NOT_TESTED notices). All six uploaded objects were read back and compared byte-for-byte before database mapping updates; SHA256 recorded per object below. This is document/storage validation, not proof of actual upgrade or complete publish QA.

## Backup and transaction evidence

Fresh internal data-host backup: `/home/netka/backups/nlg-vp217-align-20261104T073408Z/reporting.dump`; SHA256 `58614b00fb6fbfe6892feda5e1b9e7da258661e991915165116c87b78eff6f13`.

Restored into a separate same-image PostgreSQL container with `--network none`. Live/restored counts matched:52course_meta,565lessons,1022content_files,51quizzes. Isolated container removed after verification. No database exported locally. Initial combined restore attempt caught init-server readiness race; no production mutation occurred then; stable PID1 readiness used for successful reporting-only restore. Moodle not changed, so correction gate covers the only modified database.

Exact before/after metadata and old/new object hashes retained internally on app host under `/home/netka/backups/nlg-vp217-align-20261104T073408Z/`:

- before.json SHA256 `83c8f53ccbb16acb2415a0096334b58b6e4645f7853490d35cab5e0c6a9475a4`
- after.json SHA256 `45e693e522c4099fe19fab5e4270f74adb3fc6e1f510b40ed2e53699a3096441`

Course147 snapshot hash before/after (course,chapters,lessons,files,quizzes,source links): `a751e863557c0aa19ba6b291845e9e0a959cbf5491d0d6e2ce9e224af7f280c6`, unchanged. Course146 snapshot was rechecked inside transaction under course row lock to refuse concurrent overwrite. No147,quiz,Moodle,enrollment,progress,score,review or publication mutation.

## Active file identifiers and hashes

| ContentFile ID | Content | SHA256 |
|---|---|---|
| a3ed2a48-2a15-4ac1-9e1d-33b736e3bf00 | VP-1 HTML | a6a8925a1fc5f8ae63fe26d9b93f91823e0f16f2a8ae48b55eda58444346dcf9 |
| ec71ebec-27e9-4a00-80f5-f635dbd7ae29 | VP-2 HTML | d83a3423aa086f5de4cd093e112a17aa13dc261e8716f6a963f3522b9a9d014a |
| f342ac9b-29ba-485f-94df-16d9b0a859ab | VP-3 HTML | 5cbe22452012f0cd74fb28f73d8aad2ce38acd6ecc66009a132fded91c5f76c1 |
| a66fc00a-ebe4-4cef-b0e1-a8a50574ba68 | VP-R HTML | 572e8e1d174bd13feb1d4f555332117024adae49e251e6a053444732f5723fce |
| 4c98e955-470f-4948-af6a-39db4bbf0147 | WS-VP HTML | 360758b2df7bc47ab3055778c52acf274329242bc8772c7ce483621afffb1306 |
| 50bccd08-26f4-4551-97b5-047760ca879e | Aligned reviewer PDF | 7f8dd2347d8cff09c0f5f4a76914881d2b1ddee4b38d16d34586e959d62a90a4 |

## Rollback plan — not executed

After explicit authorization, verify146 remains the same draft and no intervening changes, compare current six file mappings against after.json, then restore only Course146 changed course fields,chapter objective,five lesson titles and six file metadata mappings from before.json in a guarded transaction. Old six objects remain in MinIO, so no object deletion/reupload is needed to restore the previous mapping. Preserve new objects for audit. Do not restore entire reporting dump over live, and do not modify147 or quiz/learner records. No automatic rollback or destructive action was run.

## Remaining release dependencies

Still needs verified Transfer screenshots/actual package and target-specific commands,confirmed compatibility/ports,approved upgrade+rollback guide,Sandbox dry-run and independent reviewer. Draft retained; no staging moved or post-publish task queued because no course published.
