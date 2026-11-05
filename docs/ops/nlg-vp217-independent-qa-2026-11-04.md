# Independent QA — NLG-VP217 / course 146

Verdict: **❌ ไม่ผ่าน สำหรับเผยแพร่เป็น Install & Upgrade v2.17**.

Scope: exact current course version `v2.17-aligned-draft-20261104`, independently inspected production reporting rows in explicit BEGIN READ ONLY / ROLLBACK transactions on 2026-11-04. No production write, identity impersonation, review-status change or publishing. User says tests passed; accepted as user-reported testing, not independently reproduced or supplied test artifacts.

## Checked

- One chapter `21e816e1-4384-4691-bd85-0d5b9fcd7b00`, five ordered lessons VP-1 / VP-2 / VP-3 / VP-R / WS-VP, five distinct order values; no duplicate lesson titles; total 690 minutes (11h30 estimated). Metadata Technical / NLG / level201; prerequisite130. Course hours12 differs from exact lesson sum; frontend duration display not tested.
- Five real HTML files mapped to five lessons, plus one facilitator_only reviewer PDF; no placeholder-only lesson. All six currently need_review and unpublished. Five local HTML SHA256 values match the importer's recorded live-object readback hashes. I reviewed the lesson text and all ten live quiz questions; I did not independently download the live MinIO objects again or authenticate to browser previews.
- Quiz `bf1893ff-2b44-4db1-a541-504253708201`: 10 questions, zero out-of-range correctIndex values, no near-identical question pair on manual comparison. Q01 and Q10 cover the same setting but respectively recall and troubleshooting, not identical items. Coverage: VP-1=4, VP-2=4, WS-VP=2, VP-3=0. Category quiz, not a 20-question category exam; no per-lesson ten-question quizzes. Confirm intended NLG assessment policy before applying NDPP-specific counts.
- Version labeling improved: v2.8.0 base and v2.18 preparation are explicitly separated; VP-3 correctly targets 2.16.0 → 2.17.0. This documentary correction is acceptable as a **draft planning resource**, not evidence of complete operational readiness.
- No topic-specific research.md for VP217 found in curriculum tree (research files found relate to flow/ES101); trace is instead IG280/TR217/RN217 and alignment report. Registry source links=0, skill weights=0, content reviews=0. Source-registry linkage and exact-version evidence remain required.

## Publication blockers and ownership

1. **lms-content-author / VP-3**, lesson `93365385-24c3-4cd1-9e92-a7dd1421bc82`, HTML `f342ac9b-29ba-485f-94df-16d9b0a859ab`: section2 explicitly states Transfer screenshots not fully verified, slide75 filenames inconsistent, Makefile targets/sequence unknown. Article is a preparation checklist, not executable upgrade instructions. Obtain verified 2.17 package and authorized installation/upgrade/rollback guide; reconcile actual filenames, exact commands and supported compatibility/ports with source locations. Do not guess commands.
2. **lms-content-author / VP-1, VP-2, WS-VP**: operating procedures still derive from IG280 v2.8.0; actual v2.17 compatibility is not established merely by caveats. WS-VP requires target-specific instructions and backup/restore evidence. User-reported test pass must be linked to exact package/version, commands, redacted outputs, service/function checks and rollback result; independently review these artifacts. Do not erase NOT_TESTED or assert independent testing solely from the user message.
3. **lms-content-author / quiz above**: zero questions assess VP-3 or the 2.16→2.17 upgrade objective. Add validated assessment coverage of source/target, changed components, safe sequence, validation/rollback and stop conditions; review all answers against confirmed source. Current ten questions are useful legacy-basics/safety questions only and cannot certify v2.17 upgrade competence. Do not approve by changing status alone.
4. **lms-lesson-importer / release workflow**: six unapproved files, draft quiz/questions, no source registry links, no skill mappings, no review record and no assigned independent reviewer. Prepare accurate mappings and legitimate exact-version release evidence; submit supported authenticated review workflow after content defects resolved. Independent agent report is not a human-account approval and must not be entered as another user's identity. Preserve facilitator_only PDF answers. Current application readiness report also reports release_dependencies=MISSING_DEPENDENCY.

## Handoff

No approval granted and no publication attempted. Send items1–3 to content-author (research/product-owner confirmation needed where source is absent), item4 to lesson-importer. Re-run independent QA against corrected live content and real evidence before publishing.

Requested shared queue location is outside writable workspace; parent orchestrator should enqueue these exact defects in `D:\LMS\.Codex\agent-tasks\pending` using authorized file-write access. This report is a handoff, not a claim that the queue was written.
