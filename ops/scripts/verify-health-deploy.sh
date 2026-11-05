#!/bin/sh
set -eu
CID="$(docker ps --filter label=com.docker.swarm.service.name=netka_backend -q | head -n1)"
echo "CONTAINER=$CID"
docker inspect --format '{{.Config.Image}}' "$CID"
docker cp /tmp/read-health.js "${CID}:/tmp/read-health.js"
docker cp /tmp/probe-health-deps.js "${CID}:/tmp/probe-health-deps.js"
docker cp /tmp/probe-moodle-canonical.js "${CID}:/tmp/probe-moodle-canonical.js"
docker exec "$CID" node /tmp/read-health.js
docker exec "$CID" node /tmp/probe-health-deps.js
docker exec "$CID" node /tmp/probe-moodle-canonical.js
