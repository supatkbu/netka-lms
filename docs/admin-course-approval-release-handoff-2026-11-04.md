# Admin approval release handoff — 2026-11-04

## Latest confirmed progress (supersedes historical blockers below)

- Local Git now confirms commit `59af0ed` (`feat(review): allow assigned admin self-approval with audit evidence`).
- User's terminal successfully returned hostnames for both nks-lms-app and nks-lms-proxy. This is not proof of connectivity from the sandbox session.
- User supplied current `docker service ls`: netka_backend is 1/1 with netka-lms-backend:health-0652a65; netka_frontend is 1/1 with netka-lms-frontend:nlg-adminpreview4-20261104. These are tag references, not captured image digests or proof of image retention/health.
- New release is not deployed. Remote build baselines, fresh backup/isolated restore, retained rollback images and image digests still need verification before any service update.

## Authorization and status

User authorized the next release steps: scoped commit, build, backup/isolated restore and production deploy. No course approval/publication is authorized by this release operation.

Release is NOT deployed. No commit was created. No production mutation occurred.

## Fresh evidence

- Focused backend: content-review service/controller, courses readiness and course revision: 4 suites, 49 tests passed, exit 0.
- git diff --check: no whitespace errors; line-ending warnings only.
- Scoped git add failed before staging: permission denied creating D:/LMS/lms-project/.git/worktrees/wt-exec-overdue/index.lock. The actual Git metadata is outside this session's writable root.
- Read-only SSH probe with BatchMode and ConnectTimeout=10 failed: nks-lms-app could not be resolved. No connection was established.
- Prior full-suite evidence is in admin-course-approval-verification-2026-11-04.md; no full-suite rerun is claimed in this release attempt.

## Scoped commit allowlist

Only these paths belong to this release. Do NOT use git add . or include the assignment-date/course-detail changes, output, tmp, or unrelated audit scripts.

```text
backend/src/content-review/content-review.entity.ts
backend/src/content-review/content-review.policy.ts
backend/src/content-review/content-review.service.ts
backend/src/content-review/content-review.service.spec.ts
backend/src/content-review/content-review.controller.spec.ts
backend/src/course-revision/course-revision.controller.ts
backend/src/course-revision/course-revision.service.ts
backend/src/course-revision/course-revision.service.spec.ts
backend/src/courses/courses.module.ts
backend/src/courses/courses.module.spec.ts
backend/src/courses/courses.controller.spec.ts
backend/src/enrollments/enrollments.controller.spec.ts
backend/src/org-structure/bulk-import.module.spec.ts
frontend/components/admin/ContentReviewStep.tsx
frontend/components/admin/ContentReviewStep.test.tsx
docs/admin-course-approval-policy.md
docs/admin-course-approval-verification-2026-11-04.md
docs/admin-course-approval-release-handoff-2026-11-04.md
docs/superpowers/specs/2026-11-04-admin-course-approval-design.md
docs/superpowers/plans/2026-11-04-admin-course-approval.md
docs/superpowers/plans/2026-11-04-admin-course-approval-execution.md
```

## Resume from a permitted terminal

1. Use the authorized local terminal at D:/LMS/wt-exec-overdue with Git metadata access and the normal production SSH configuration/network. Do not modify ACLs, hosts or security settings as a workaround.
2. Stage the exact allowlist, inspect git diff --cached --name-only and git diff --cached --check, then commit with message: feat(review): allow assigned admin self-approval with audit evidence. Do not amend unrelated commits or push automatically.
3. Verify SSH to nks-lms-app and nks-lms-proxy. Capture current backend/frontend service image digests, matching remote build directories and frontend build arguments from the approved deployment configuration. Values from historical reports are not proof of current state.
4. Create fresh backup/audit artifacts under D:/LMS/.Codex/backups/admin-course-approval/. Verify SHA256, restore to a uniquely named isolated --network none container and compare source/restored row counts. Do not restore onto a live database or delete existing backups.
5. Retain current images for rollback. Copy prior build directories, transfer only committed release sources, normalize CRLF and compare hashes against committed source. Validate the committed subset against the build baseline; local full tests included unrelated dirty files and do not prove an isolated release build.
6. Build traceable backend/frontend image tags from that commit using verified build arguments. Check compiled policy marker and actual revision actor propagation in the images. No schema migration is expected for this feature; compare actual migration parity rather than bypassing preflight.
7. Update the exact services only after all preceding gates pass. Confirm rollout convergence, Docker health and backend /health. Public frontend /api/health historically redirects to login and must not be reported as backend readiness.
8. Verify authenticated Admin assignment/self-review and rejection of wrong actors through the application; do not fabricate approval records, approve a real course or publish content merely as a smoke test. Preserve other release gates.
9. Record commit, image digests, backup/restore proof, checks and explicit rollback service-update commands using the captured old images. If evidence is missing, stop before rollout.

No executable Docker/service-update command is supplied with guessed image/build/service values.

## SSH credential-file preflight follow-up

User supplied a local SSH credential file and authorized a connection test. The local read-only preflight did not recognize an unambiguous username/password field pair, including common user/username/login and pass/password/pwd labels or user@IP notation. No credential values were printed or copied into this report, and no authentication attempt was made. The preflight uses strict host-key rejection; it does not disable host verification.

Required input is the file format (field labels/structure only, without secret values), not credentials pasted into chat. Git metadata permission remains a separate release blocker. NLG-VP217 also retains the documented release-evidence gates; neither a successful SSH login nor deployment alone approves or publishes the course.
