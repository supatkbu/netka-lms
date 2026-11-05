#!/usr/bin/env bash
set -euo pipefail
minio_container="$(docker ps -q --filter name=netka_minio | head -n 1)"
docker exec "$minio_container" sh -c 'mc alias list --json' |
  sed -n 's/.*"alias":"\([^"]*\)".*/\1/p'
