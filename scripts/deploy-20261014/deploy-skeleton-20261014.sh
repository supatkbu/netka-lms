#!/usr/bin/env bash
# Deploy loading skeletons for dashboard + catalog (commit bb3f70c on feat/exec-overdue-list) — frontend only.
# Base build dir = quizux-20261014 (current prod); both files md5-verified identical to HEAD~1 before overlay.
set -euo pipefail
TAG=skeleton-20261014
BASE=quizux-20261014
SRC=/d/LMS/wt-exec-overdue/frontend

# 1) copy current prod build dir
ssh nks-lms-app "cp -r ~/build/${BASE}-frontend ~/build/${TAG}-frontend"

# 2) overlay only the two changed files
scp "$SRC/app/(app)/dashboard/page.tsx" "nks-lms-app:~/build/${TAG}-frontend/app/(app)/dashboard/page.tsx"
scp "$SRC/app/(app)/catalog/page.tsx"   "nks-lms-app:~/build/${TAG}-frontend/app/(app)/catalog/page.tsx"
ssh nks-lms-app "cd ~/build/${TAG}-frontend && sed -i 's/\r\$//' 'app/(app)/dashboard/page.tsx' 'app/(app)/catalog/page.tsx'"

# 3) build image
ssh nks-lms-app "cd ~/build/${TAG}-frontend && docker build -q --build-arg NEXT_PUBLIC_API_URL=http://backend:4000 --build-arg NEXT_PUBLIC_KEYCLOAK_ISSUER=http://localhost:8081/realms/netka-academy -t netka-lms-frontend:${TAG} ."

# 4) verify the new skeleton markup is in the image (expect a file path)
ssh nks-lms-app "docker run --rm --entrypoint sh netka-lms-frontend:${TAG} -c 'grep -rl animate-pulse /app/.next/server/app 2>/dev/null | head -3'"

# 5) roll out (rollback = same command with netka-lms-frontend:quizux-20261014)
ssh nks-lms-proxy "docker service update --image netka-lms-frontend:${TAG} netka_frontend"
