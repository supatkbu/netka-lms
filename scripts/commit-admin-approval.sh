#!/usr/bin/env bash
# Run from Supat's Git Bash. Local scoped commit only; no SSH, push or deploy.
set -euo pipefail
cd /d/LMS/wt-exec-overdue
if [[ "${1:-}" != "--commit" ]]; then
  echo 'Usage: bash scripts/commit-admin-approval.sh --commit'
  exit 2
fi
if [[ "$(git branch --show-current)" != 'fix/ui-test-2026-10-19' ]]; then
  echo 'STOP: unexpected branch.'
  exit 1
fi
if [[ -n "$(git diff --cached --name-only)" ]]; then
  echo 'STOP: index already has staged changes; inspect them without discarding.'
  exit 1
fi
paths=(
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
)
for path in "${paths[@]}"; do
  [[ -f "$path" ]] || { echo "STOP: missing $path"; exit 1; }
done
git diff --check -- "${paths[@]}"
(cd backend && npm test -- --runInBand \
  src/content-review/content-review.service.spec.ts \
  src/content-review/content-review.controller.spec.ts \
  src/courses/courses.module.spec.ts \
  src/course-revision/course-revision.service.spec.ts \
  src/courses/courses.controller.spec.ts \
  src/enrollments/enrollments.controller.spec.ts \
  src/org-structure/bulk-import.module.spec.ts)
(cd frontend && npm test -- components/admin/ContentReviewStep.test.tsx --maxWorkers=1 --no-file-parallelism)
# Recheck the index after the test run; do not include somebody else's staged work.
[[ -z "$(git diff --cached --name-only)" ]] || { echo 'STOP: index changed during tests.'; exit 1; }
git add -- "${paths[@]}"
while IFS= read -r staged; do
  allowed=false
  for path in "${paths[@]}"; do
    [[ "$staged" != "$path" ]] || allowed=true
  done
  [[ "$allowed" == true ]] || { echo 'STOP: unexpected staged path; inspect index.'; exit 1; }
done < <(git diff --cached --name-only)
git diff --cached --check
git diff --cached --stat
git commit -m 'feat(review): allow assigned admin self-approval with audit evidence'
git log -1 --format='%h %s'
echo 'LOCAL COMMIT COMPLETE. Nothing pushed or deployed. Backup/restore and release build still required.'
