#!/bin/sh
set -eu
for image in netka-lms-backend:topicdel-20261027 netka-lms-backend:health-0652a65; do
  echo "IMAGE=$image"
  docker run --rm --entrypoint sh "$image" -c '
    find ./dist/migrations -maxdepth 1 -type f -name "*.migration.js" -print0 | sort -z | xargs -0 sha256sum | sha256sum
    find ./dist/migrations -maxdepth 1 -type f -name "*.migration.js" | wc -l
    sha256sum ./dist/health.module.js
  '
done
