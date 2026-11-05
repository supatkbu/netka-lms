#!/usr/bin/env bash
set -euo pipefail
d=$(docker ps -q --filter name=netka_moodle-db | sed -n '1p')
docker inspect -f '{{.Config.Image}}' "$d"
docker exec "$d" sh -lc 'command -v mysql || command -v mariadb || true'
