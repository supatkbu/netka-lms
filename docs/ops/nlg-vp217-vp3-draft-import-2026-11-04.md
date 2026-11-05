# Course146 VP-3 question supplement — Draft import completed

Scope: append ten new independently QA-checked planning questions to existing NLG-VP217 draft quiz only. No course/content/source/skill/review/publication/owner/Moodle or learner mutation. No Course147 write.

## Read-back result

- courseId146; quizId `bf1893ff-2b44-4db1-a541-504253708201` retained.
- Question pool10→20: first10original questions preserved exactly; appended ten unique codes `NLG-VP217-VP3-20261104-Q01`…`Q10`, all Draft. Quiz remains Draft.
- questionsPerSet10,maxAttempts2,passScore80 and every other quiz setting preserved exactly. No second quiz/course exam created; no question-bank rows inserted or approved.
- Before and after:0enrollments,0quiz_attempts for146. Guard rechecked inside transaction before commit.
- No duplicate code or stem among20; every new item has four choices and valid correctIndex0–3. Preserved legacy questions were already validated in the prior import.
- Course147 snapshot hash before/after unchanged: `2f5fb9c9388019e0c4384dc7fda1be42e8b4a359334ab86f6888798c5db62396` (course,chapters,lessons,content_files,quiz).
- Legacy first10 JSON SHA256 before/after: `bb7d0011af63b079861da38e0f0d016c3d2d1ef0561600ee43c16ca172e304ba`.
- Combined20 JSON SHA256: `d0d1b117ba92c5898d164769f4778d8a3401c7146213f2e7cd0c0223693a80ec`.

## Source artifact and independent QA

`tmp/nlg-vp217-closeout/VP-3/quiz.json` SHA256 `00d0a333277601a2d712d0a064326bda86113e6770f57e16d18e9c6020e4b749` checked before transfer and again inside production backend container before any write. Limited independent QA recorded in `nlg-vp217-vp3-supplement-independent-qa-2026-11-04.md`; it permits Draft import only, not release approval. The new pool assesses source-aligned planning, not verified executable upgrade competence.20pool items do not automatically satisfy cross-topic category exam or ten-per-lesson requirements.

## Fresh backup / restore / rollback

Data-host full reporting backup retained internally: `/home/netka/backups/nlg-vp217-align-20261104T075811Z/reporting.dump`, SHA256 `20d8d74a04654cbdee8c57db30e6b1fbe8839946478d257d7ebf1a01b1b3cdc8`. Isolated same-image PostgreSQL restore with networknone matched live counts52course_meta/565lessons/1022content_files/51quizzes before mutation. No database exported locally.

App-host exact quiz snapshots retained at `/home/netka/backups/nlg146-vp3-draft-20261104T075811Z/`:

- before.json SHA256 `b45443e3b13aa258253b36f6f5992b2d613c31f1631cef63a65bd375c753deb3`
- after.json SHA256 `da556fbc6b69900d849ba17ebf42d49abf98638f3172ea70e7d45a4361b016d1`

Rollback was not executed. After explicit approval and confirming no intervening edits or learner attempts, restore only this quiz's questions from before.json under row lock/after-hash guard. Preserve all settings/identity and147. Do not restore the whole reporting database over live.

## Remaining gates

Course146 remains Draft/pending; files need_review/unpublished; reviewer admin remains owner-ineligible; source registry and global NLG skill allocation unresolved; release-control evidence absent. No human approval impersonated, no passed checklist forged, no release intent converted into fabricated technical test evidence. No publish and therefore no post-publish queue entry.
