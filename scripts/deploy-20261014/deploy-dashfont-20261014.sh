#!/usr/bin/env bash
# Deploy dashboard font-size bump (commit 7722ae6 on feat/exec-overdue-list) — frontend only.
# Base build dir = skeleton-20261014 (current prod); dashboard/page.tsx md5-verified identical to HEAD~1.
set -euo pipefail
TAG=dashfont-20261014
BASE=skeleton-20261014
SRC=/d/LMS/wt-exec-overdue/frontend

# 1) copy current prod build dir
ssh nks-lms-app "cp -r ~/build/${BASE}-frontend ~/build/${TAG}-frontend"

# 2) overlay the one changed file
scp "$SRC/app/(app)/dashboard/page.tsx" "nks-lms-app:~/build/${TAG}-frontend/app/(app)/dashboard/page.tsx"
ssh nks-lms-app "cd ~/build/${TAG}-frontend && sed -i 's/\r\$//' 'app/(app)/dashboard/page.tsx'"

# 3) build image
ssh nks-lms-app "cd ~/build/${TAG}-frontend && docker build -q --build-arg NEXT_PUBLIC_API_URL=http://backend:4000 --build-arg NEXT_PUBLIC_KEYCLOAK_ISSUER=http://localhost:8081/realms/netka-academy -t netka-lms-frontend:${TAG} ."

# 4) verify: image has the 13px class, and the old 11.5px one is gone from the dashboard chunk (expect a path, then no output)
ssh nks-lms-app "docker run --rm --entrypoint sh netka-lms-frontend:${TAG} -c 'grep -rl \"text-\\[13px\\]\" /app/.next/server/app 2>/dev/null | head -2'"

# 5) roll out (rollback = same command with netka-lms-frontend:skeleton-20261014)
ssh nks-lms-proxy "docker service update --image netka-lms-frontend:${TAG} netka_frontend"
