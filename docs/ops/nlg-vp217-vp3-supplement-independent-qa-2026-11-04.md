# Independent QA: VP-3 draft assessment supplement

## Verdict

**✅ ผ่าน เฉพาะความพร้อมนำเข้า Draft ของข้อสอบวางแผน VP-3 จำนวน 10 ข้อ**. This is NOT course publication approval, NOT operational competency certification, and NOT an authenticated reviewer-account approval.

Reviewed all ten question stems, four choices, correct answers, explanations and sourceRefs individually against the supplied research handoff and corrected lesson. Also checked the underlying version-alignment report's TR217 slide71–78 / RN217 page1–2 evidence table and researcher A_version_changes provenance/limitations. No fresh external fact-check or unverified operational command approval.

Artifact approved for this limited handoff: `tmp/nlg-vp217-closeout/VP-3/quiz.json`, SHA256 `00d0a333277601a2d712d0a064326bda86113e6770f57e16d18e9c6020e4b749`.

## Semantic checks (all items)

| Item suffix | Checked answer and source grounding |
|---|---|
| Q01 | 2.16.0 → 2.17.0; directly matches TR217 slide71, no generalized upgrade path. |
| Q02 | correlation/nksapi/nkssms .env review; matches slides71–72, does not infer variable values. |
| Q03 | nksapi/nkssms compose filenames; matches slide73, does not certify contents/sequence. |
| Q04 | FleetDM-specific documentation for MDM scope; matches slides77–78 and preserves limitation. |
| Q05 | Resolve slide75 heading/text filename conflict using visual/package evidence; correctly avoids guessing. |
| Q06 | Obtain verified v2.17 Make targets rather than borrowing v2.8/v2.18; supported by lesson sections1–2,5. |
| Q07 | Actual before/after function checks scoped to package/licensing, not inferred from container state; lesson section3/RN217 planning. |
| Q08 | Redacted evidence without passwords/key/token; lesson sections2,4. No secret or executable key instruction included. |
| Q09 | Verified commands and restore result required in addition to sandbox/backup file; lesson section4. |
| Q10 | Incomplete service-only evidence cannot certify all function/restore results; lesson sections3–4. Does not negate user's reported test pass or expand it beyond supplied evidence. |

Each item has one supported correct answer. No semantic near-duplicate requiring removal: Q05 source conflict, Q06 command provenance, Q09 pre-run readiness, Q10 post-run evidence address distinct decisions. Q03 distractors are intentionally recognizable non-compose files; acceptable for easy recall, not a hard skills test. No content correction required for Draft import.

Ran supplied read-only validator: count10, easy4/medium4/hard2; zero old/new code overlaps; ten legacy items preserved; maximum new stem similarity0.3713. Verified reported research/lesson/quiz hashes match manifest. Validator's independentQA=PENDING is author-stage metadata, not a reason to alter content; importer may record this report separately using legitimate workflow.

## Import boundary / remaining blockers

- Append only these ten unique codes `NLG-VP217-VP3-20261104-Q01`…`Q10` as Draft, preserving all old questions, settings and audit history. Do not overwrite approved legacy identities or convert a planning assessment into a certification exam.
- Do not equate a total20 question pool with complete category-exam compliance. This remains a VP-3 planning supplement, not a new independently authored cross-topic category exam. Ten-per-lesson coverage for other required lessons and review/workshop policy remain unresolved.
- Confirmed v2.17 executable install/upgrade/rollback instructions, package/compatibility/ports, slide75 resolution and exact-version redacted test/restore evidence remain missing. No change to prior full-course ❌ publication verdict.
- Owner `admin` cannot be its own independent reviewer. Do not approve under admin or impersonate an authorized account. Supported authenticated review, source/skill mappings, file review and release-control checks remain importer responsibilities.

No production mutations or shared queue writes were performed. Return this clean limited-scope approval and hashes to lms-lesson-importer via parent; full-course defects remain in the earlier independent QA handoff.
