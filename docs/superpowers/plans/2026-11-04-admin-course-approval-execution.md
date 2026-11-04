# Execution ledger — plan: 2026-11-04-admin-course-approval.md

Local implementation only. No commit, deployment, identity changes, approval or publication of actual courses.

## Rulings

- User authorization changes the human Admin workflow for every course, not agent self-approval policy. Controller Admin role, assigned actor, complete checklist, immutable rounds and all other release gates remain.
- Legacy independent reviews remain valid under existing rules. Legacy self-reviews are not retroactively authorized. New passed approvals receive server-owned `__assigned_admin_review_v1` evidence in existing checklist JSONB, requiring valid submitted/reviewed timestamps for the self-review exception. All client checklist keys starting `__` are rejected. No migration.
- All newly passed assigned Admin reviews record this policy evidence, including independent reviews, so a revision creator can be identified contextually without mislabelling independent reviews as self-review. UI self-review labels derive from identities, never the marker.
- Revision review submission previously attributed the request to revision.createdBy. It now requires the actual authenticated request actor; revision creator remains unchanged. No fallback actor is fabricated.
- Existing owner aliases such as username `admin` versus Keycloak UUID cannot reliably be resolved locally. Owner-specific warning relies on exact ID equality; submitter equality still detects actual self-review in saved history. Authorization never trusts display labels.
- Existing dirty assignment date and course detail changes are untouched. Parent owns the policy/spec documents. No execution script that commits is used because this plan expressly forbids commit.

## Task evidence

- Task 1 RED: service tests failed 4/10 for original self-assignment rejection, missing authenticated submitter validation, reserved-marker injection, self-approval rejection. GREEN 10/10 after minimal implementation. Controller tests exercise real RolesGuard and actual subject forwarding, not source-text matching.
- Task 2 RED: new complete self-review readiness returned false under original independent-only condition. GREEN 30/30 course service tests, including legacy unmarked review rejection, missing/future timestamp, actor mismatch, incomplete checklist and five unchanged release gates.
- Task 3 RED: both UI tests failed for absent Admin-only assignment placeholder/warning and self-review history label. GREEN 2/2 after UI changes. No role restrictions removed or new automatic approval introduced.
- Revision RED: both creator submission and policy-evidenced publication failed original creator restrictions. Minimal policy exception applied with actual authenticated actor propagation. Full suite verifies final result.
- Full verification commands: backend/frontend `npm.cmd test`; backend/frontend `npm.cmd run typecheck`. Outputs captured in `tmp/admin-approval-*-tests.log` and `tmp/admin-approval-*-typecheck.log`; final results reported separately after completion.

Independent whole-change code review dispatched by parent. No browser or production regression claim is made from local unit tests.
