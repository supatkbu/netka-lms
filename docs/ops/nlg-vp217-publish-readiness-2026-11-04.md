# NLG-VP217 course146 — authorized release intent, publishing blocked

User reported “ทดสอบแล้วผ่าน”, then authorized “อนุมัติ และเผยแพร่”. Scope is146only, not147. Test success is user-reported; no independent test execution/evidence was fabricated or inserted.

Read-only inspection invoked the actual running production `CoursesService.checkPublishReadiness('146')` with its real TypeORM repositories and release-control service. PostgreSQL connections set `default_transaction_read_only=on`; no app context/scheduler was started. No statuses,content,review,publication,source mappings,skills,questions,learner data or Moodle records changed.

## Actual readiness result

`ready=false`

| Check | Result | Current evidence |
|---|---|---|
| objectives | PASS | Objectives and learning outcomes present |
| modules_lessons | PASS | Existing module and five lessons |
| reviewed | BLOCKED | Course146draft/pending; ownerUserId=admin; reviewerUserId=null,reviewedBy=null; content_reviews empty |
| content_files | BLOCKED | All6files need_review,published=false; no lesson has release-valid content yet |
| source_links | BLOCKED | 0course_source_links; textual citations alone do not satisfy registry linkage |
| assessment | BLOCKED | Quizbf1893ff-2b44-4db1-a541-504253708201 draft;10questions all statusdraft |
| skill_mapping | BLOCKED | 0course_skill_weights |
| release_dependencies | BLOCKED | MISSING_DEPENDENCY for exact versionv2.17-aligned-draft-20261104 |

Publication history count0. Course147 also remainsdraft/pending/versionv2-draft with no assigned reviewer; it was not altered or placed in release scope.

## Required next input/workflow

Identify an actual authorized independent reviewer account, different from creator/owneradmin, and have that identity submit a real complete review through the authenticated supported workflow. User release authorization is not permission to impersonate another reviewer or manufacture passed checklists/release evidence.

The release preparation must also legitimately review/activate correct learner files and assessment, establish accurate source/skill mappings, and provide exact-version release-control evidence; do not SQL-flip these flags or invent references just to pass readiness. The consolidated PDF contains answers and must stay facilitator_only even after future release. An independent reviewer selection alone does not automatically satisfy all six blockers.

No publishing attempted, no backup/restore operation needed for this read-only inspection, no post-publish task queued because publication did not occur.
