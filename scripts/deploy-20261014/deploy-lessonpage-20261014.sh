#!/usr/bin/env bash
# Deploy the quiz UX + confirm dialog + next-lock reason into the REAL lesson-player route
# (frontend/app/(app)/learning/[id]/page.tsx, commit 3321701 on feat/exec-overdue-list).
# Earlier deploys put these in components/learning/LegacyLearningView.tsx, which this lineage does not import.
# Base = newest build dir (confirm-20261014 at time of writing); abort unless page.tsx there is the pre-change version.
set -euo pipefail
TAG=lessonpage-20261014
SRC="/d/LMS/wt-exec-overdue/frontend/app/(app)/learning/[id]/page.tsx"
OLD_MD5=fa01657b733cc2c40f7dca8e8339b1a3

BASE_DIR=$(ssh nks-lms-app "ls -dt ~/build/*-frontend | head -1")
echo "base build dir: $BASE_DIR"
GOT=$(ssh nks-lms-app "md5sum '$BASE_DIR/app/(app)/learning/[id]/page.tsx' | cut -c1-32")
[ "$GOT" = "$OLD_MD5" ] || { echo "ABORT: base page.tsx md5 $GOT != expected $OLD_MD5"; exit 1; }
echo "current service image: $(ssh nks-lms-proxy "docker service inspect netka_frontend --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'")"

# 1) copy base, 2) overlay the one file
ssh nks-lms-app "cp -r $BASE_DIR ~/build/${TAG}-frontend"
scp "$SRC" "nks-lms-app:~/build/${TAG}-frontend/app/(app)/learning/[id]/page.tsx"
ssh nks-lms-app "cd ~/build/${TAG}-frontend && sed -i 's/\r\$//' 'app/(app)/learning/[id]/page.tsx'"

# 3) build image
ssh nks-lms-app "cd ~/build/${TAG}-frontend && docker build -q --build-arg NEXT_PUBLIC_API_URL=http://backend:4000 --build-arg NEXT_PUBLIC_KEYCLOAK_ISSUER=http://localhost:8081/realms/netka-academy -t netka-lms-frontend:${TAG} ."

# 4) verify the new quiz strings are in the image (expect a path)
ssh nks-lms-app "docker run --rm --entrypoint sh netka-lms-frontend:${TAG} -c 'grep -rl ออกจากแบบทดสอบ /app/.next/static 2>/dev/null | head -2'"

# 5) roll out (rollback = same command with the image tag printed as 'current service image' above)
ssh nks-lms-proxy "docker service update --image netka-lms-frontend:${TAG} netka_frontend"
