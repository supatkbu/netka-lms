#!/usr/bin/env bash
# Deploy global focus ring + body line-height 1.6 (globals.css only) — frontend only.
# Base = the NEWEST frontend build dir on nks-lms-app, so this stacks correctly on top of
# either dashfont-20261014 (if deploy-confirm hasn't run) or confirm-20261014 (if it has).
# Guard: base globals.css must still be the pre-change version (md5 below) or the script aborts.
set -euo pipefail
TAG=focus-20261014
SRC=/d/LMS/wt-exec-overdue/frontend/app/globals.css
OLD_MD5=3eee9093c67e46446d895d1f03288f34

BASE_DIR=$(ssh nks-lms-app "ls -dt ~/build/*-frontend | head -1")
echo "base build dir: $BASE_DIR"
GOT=$(ssh nks-lms-app "md5sum $BASE_DIR/app/globals.css | cut -c1-32")
[ "$GOT" = "$OLD_MD5" ] || { echo "ABORT: base globals.css md5 $GOT != expected $OLD_MD5"; exit 1; }
echo "base dir is the service's current image? check: $(ssh nks-lms-proxy "docker service inspect netka_frontend --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'")"

# 1) copy base build dir, 2) overlay globals.css
ssh nks-lms-app "cp -r $BASE_DIR ~/build/${TAG}-frontend"
scp "$SRC" "nks-lms-app:~/build/${TAG}-frontend/app/globals.css"
ssh nks-lms-app "sed -i 's/\r\$//' ~/build/${TAG}-frontend/app/globals.css"

# 3) build image
ssh nks-lms-app "cd ~/build/${TAG}-frontend && docker build -q --build-arg NEXT_PUBLIC_API_URL=http://backend:4000 --build-arg NEXT_PUBLIC_KEYCLOAK_ISSUER=http://localhost:8081/realms/netka-academy -t netka-lms-frontend:${TAG} ."

# 4) verify the focus-visible rule is in the built CSS (expect a path)
ssh nks-lms-app "docker run --rm --entrypoint sh netka-lms-frontend:${TAG} -c 'grep -rl \"focus-visible\" /app/.next/static/css 2>/dev/null | head -2'"

# 5) roll out (rollback = same command with the previous image tag, see 'base build dir' printed above)
ssh nks-lms-proxy "docker service update --image netka-lms-frontend:${TAG} netka_frontend"
