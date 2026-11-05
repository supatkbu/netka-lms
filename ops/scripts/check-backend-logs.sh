#!/bin/sh
set -eu
CID="$(docker ps --filter label=com.docker.swarm.service.name=netka_backend -q | head -n1)"
docker logs --since 10m --tail 120 "$CID" 2>&1 | grep -E 'ERROR|Error|Exception|ECONNREFUSED|migration' || true
