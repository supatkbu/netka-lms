#!/usr/bin/env bash
# Deploy in-app confirm dialog (1b63083) + lesson-player next-lock reason (HEAD, LegacyLearningView.tsx carries both) — frontend only.
# Base build dir = focus-20261014 (current prod, includes globals.css focus ring + skeleton + dashfont); the 4 modified files are unchanged since dashfont so md5 vs HEAD~1 still holds. 1 new file.
set -euo pipefail
TAG=confirm-20261014
BASE=focus-20261014
SRC=/d/LMS/wt-exec-overdue/frontend
DST="nks-lms-app:~/build/${TAG}-frontend"

# 1) copy current prod build dir
ssh nks-lms-app "cp -r ~/build/${BASE}-frontend ~/build/${TAG}-frontend"

# 2) overlay the 4 changed files + the new component
scp "$SRC/components/ui/ConfirmDialog.tsx"                  "$DST/components/ui/ConfirmDialog.tsx"
scp "$SRC/app/(app)/course/[id]/page.tsx"                   "$DST/app/(app)/course/[id]/page.tsx"
scp "$SRC/components/learning/CourseTrainingSessions.tsx"   "$DST/components/learning/CourseTrainingSessions.tsx"
scp "$SRC/components/learning/LegacyLearningView.tsx"       "$DST/components/learning/LegacyLearningView.tsx"
scp "$SRC/components/learning/TrainingSessionPicker.tsx"    "$DST/components/learning/TrainingSessionPicker.tsx"
ssh nks-lms-app "cd ~/build/${TAG}-frontend && sed -i 's/\r\$//' components/ui/ConfirmDialog.tsx 'app/(app)/course/[id]/page.tsx' components/learning/CourseTrainingSessions.tsx components/learning/LegacyLearningView.tsx components/learning/TrainingSessionPicker.tsx"

# 3) build image
ssh nks-lms-app "cd ~/build/${TAG}-frontend && docker build -q --build-arg NEXT_PUBLIC_API_URL=http://backend:4000 --build-arg NEXT_PUBLIC_KEYCLOAK_ISSUER=http://localhost:8081/realms/netka-academy -t netka-lms-frontend:${TAG} ."

# 4) verify the new dialog text is in the image (expect a path)
ssh nks-lms-app "docker run --rm --entrypoint sh netka-lms-frontend:${TAG} -c 'grep -rl confirm-dialog-title /app/.next/static 2>/dev/null | head -2'"

# 5) roll out (rollback = same command with netka-lms-frontend:focus-20261014)
ssh nks-lms-proxy "docker service update --image netka-lms-frontend:${TAG} netka_frontend"
