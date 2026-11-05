# NLG-VP217 / NLG241 — production draft creation

Created 2026-11-04 via supported Moodle `core_course_create_courses` Web Service (source of course identity) plus reporting metadata transaction and MinIO upload. No application deployment or code change.

| Code | Moodle/course ID | Chapters | Lessons | Documents | Draft quiz | Estimated lesson time |
|---|---|---|---|---|---|---|
| NLG-VP217 | 146 | 1 | 5 | 6 | 10 questions | 690 min / 11h30 |
| NLG241 | 147 | 1 | 7 | 8 | 10 questions | 450 min / 7h30 |

Both course_meta.status=draft, reviewStatus=pending, ownerUserId=admin, reviewer unassigned, no self-review. Moodle visible=0. Every ContentFile status=need_review, published=false, isFreePreview=false. Twelve lesson HTML documents are learner-classified but unpublished; both consolidated PDFs include answer appendices and are facilitator_only, not learner handouts. Quizzes status=draft, questionsPerSet=10, maxAttempts=2, passScore=80; no invented 20-question exams or lesson quizzes. No enrollment, assignment, publication, progress or score write. Enrollment readback for146/147=0.

## Validation

- Read live Moodle and reporting state before creation: neither requested course existed.
- Original source lesson order/count/minutes read back after insert and matched 5/7 topics, 690/450 minutes. Backend existing lesson-minutes aggregation derives duration from actual lesson durations; legacy integer course_meta.hours is rounded12/8, not the precise displayed estimate.
- Existing peer course130 NLG211,131 NLG212,137 NLG231 all use level201. Source import codes VP and241 cannot be stored in the live101/201/301/401/501 enum; mapped both to201 using established practitioner convention, retaining original course codes/titles. First attempted VP metadata transaction rejected invalidVP and rolled back; exact hidden shell146 was reused under duplicate/metadata guard, not recreated.
- Every uploaded object was read back from MinIO and compared byte-for-byte with input buffer:14/14 match. MIME text/html for lessons; application/pdf for consolidated reviewer PDFs.
- Parent independently checked all12 lesson HTMLs in local Chrome: embedded images decode, no scripts, no raw Mermaid, no horizontal overflow. Application content controller serves configured MIME inline. Authenticated production browser previews NOT_TESTED (user browser left untouched).
- Anonymous request to /api/courses/146 returns307 /login?callbackUrl=%2Fapi%2Fcourses%2F146. Draft visibility also protected by backend published-course filter and Moodle visible0. No claim this alone proves authenticated role matrix.
- Quiz JSON exactly10 each; correctIndex in choices range, preserved draft. Author-independent factual review / Lab dry-run / complete publishing QA NOT_COMPLETED.

## Fresh backup and isolated restore evidence

Kept on internal data host (not exported to local): `/home/netka/backups/nlg-two-drafts-20261104T070029Z/`.

- reporting.dump SHA256 `2807571f8f1dfeae381979f08cbd4c9fee416f118cbb27a4f1f803aa68cf4f93`
- moodle.sql SHA256 `0f2a4b204a80e33e628a6baab759e7dcabc3328dad643e168eebfcf5aa7f903d`
- Both restored in separate same-image containers with --network none. Reporting live/restored counts matched:50course_meta,553lessons,1008content_files,49quizzes; Moodle courses51. Isolated test containers cleaned after comparison; backups retained.

## Remaining dependencies

VP217 source mixes IG280/v2.8.0 install documentation and v2.18 preparation; target-version installation guide must be reconciled. NLG241 lacks actual parser.conf and Sandbox dry-run. These caveats are retained in course/file descriptions. Independent reviewer needed before release. No staging moved because neither course was published. No videos imported.

## Rollback (instructions only, not executed)

Keep both hidden/draft while investigating. For explicit approved removal: first verify identities146=NLG-VP217 and147=NLG241, no new enrollments/attempts/references since creation, snapshot those exact new reporting rows and14storage keys; then remove only those new metadata/children/objects using supported deletion and Moodle Web Service course deletion after authorization. Do not restore the entire backup over live because that would roll back unrelated concurrent work. Full backup is recovery evidence and isolated reconciliation source, not an automatic whole-production rollback.

Course-detail URLs: https://learn.netka.internal/course/146 and https://learn.netka.internal/course/147 (draft/admin access required; authenticated browser navigation NOT_TESTED).
