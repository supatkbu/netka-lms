#!/usr/bin/env bash
# Deploy quiz UX fix (commit 572d85f on feat/exec-overdue-list) — frontend only.
# Run from Git Bash on this PC. Steps 4-5 are the ones Claude is blocked from running.
set -euo pipefail
TAG=quizux-20261014
SRC=/d/LMS/wt-exec-overdue/frontend/components/learning/LegacyLearningView.tsx

# 1) copy previous prod build dir (facvis-20261009 = current prod, md5-verified identical to HEAD~1)
ssh nks-lms-app "cp -r ~/build/facvis-20261009-frontend ~/build/${TAG}-frontend"

# 2) overlay only the one changed file, strip CRLF
scp "$SRC" nks-lms-app:~/build/${TAG}-frontend/components/learning/LegacyLearningView.tsx
ssh nks-lms-app "sed -i 's/\r\$//' ~/build/${TAG}-frontend/components/learning/LegacyLearningView.tsx"

# 3) build image
ssh nks-lms-app "cd ~/build/${TAG}-frontend && docker build -q --build-arg NEXT_PUBLIC_API_URL=http://backend:4000 --build-arg NEXT_PUBLIC_KEYCLOAK_ISSUER=http://localhost:8081/realms/netka-academy -t netka-lms-frontend:${TAG} ."

# 4) verify the change is inside the image (expect 1+)
ssh nks-lms-app "docker run --rm --entrypoint sh netka-lms-frontend:${TAG} -c 'grep -rl ออกจากแบบทดสอบ /app/.next 2>/dev/null | head -1'"

# 5) roll out (frontend only; rollback = same command with netka-lms-frontend:facvis-20261009)
ssh nks-lms-proxy "docker service update --image netka-lms-frontend:${TAG} netka_frontend"
