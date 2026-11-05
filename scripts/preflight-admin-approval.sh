#!/usr/bin/env bash
# Run from Supat's Git Bash. Read-only remote diagnostics, never a deployment.
set -euo pipefail
cd /d/LMS/wt-exec-overdue
release=59af0ed
git cat-file -e "${release}^{commit}"
audit_dir="/d/LMS/.Codex/backups/admin-course-approval/preflight-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$audit_dir"
exec > >(tee "$audit_dir/preflight.log") 2>&1
printf 'AUDIT_DIRECTORY %s\n' "$audit_dir"
git show -s --format='RELEASE %H %s' "$release"

source_files=(
  backend/src/content-review/content-review.entity.ts
  backend/src/content-review/content-review.policy.ts
  backend/src/content-review/content-review.service.ts
  backend/src/course-revision/course-revision.controller.ts
  backend/src/course-revision/course-revision.service.ts
  backend/src/courses/courses.module.ts
  frontend/components/admin/ContentReviewStep.tsx
  frontend/Dockerfile
)
for path in "${source_files[@]}"; do
  for revision in "${release}^" "$release"; do
    hash=$(git show "${revision}:${path}" | sed 's/\r$//' | sha256sum | cut -d ' ' -f1)
    printf 'COMMITTED_SOURCE %s %s %s\n' "$revision" "$path" "$hash"
  done
done

ssh -o ConnectTimeout=10 nks-lms-proxy 'bash -s' <<'PROXY'
set -euo pipefail
hostname
for service in netka_backend netka_frontend; do
  docker service inspect --format '{{.Spec.Name}} {{.Spec.TaskTemplate.ContainerSpec.Image}}' "$service"
  docker service ps --filter desired-state=running --format '{{.Name}} {{.Node}} {{.CurrentState}}' "$service"
done
PROXY

ssh -o ConnectTimeout=10 nks-lms-app 'bash -s' <<'APP'
set -euo pipefail
hostname
for image in netka-lms-backend:health-0652a65 netka-lms-frontend:nlg-adminpreview4-20261104; do
  printf 'IMAGE_REFERENCE %s\n' "$image"
  docker image inspect --format '{{.Id}} {{json .RepoDigests}}' "$image"
done
for service in netka_backend netka_frontend; do
  docker ps --filter "label=com.docker.swarm.service.name=$service" --format '{{.Image}} {{.Status}}'
done
front=/home/netka/build/nlg-adminpreview4-20261104-frontend
for relative in components/admin/ContentReviewStep.tsx Dockerfile; do
  file="$front/$relative"
  if [[ -f "$file" ]]; then
    hash=$(sed 's/\r$//' "$file" | sha256sum | cut -d ' ' -f1)
    printf 'FRONTEND_BASE_SOURCE %s %s\n' "$file" "$hash"
  else
    printf 'MISSING_FRONTEND_BASE_SOURCE %s\n' "$file"
  fi
done
printf 'FRONTEND_PUBLIC_BUILD_ARGUMENT_DECLARATIONS\n'
grep -E '^ARG NEXT_PUBLIC_|^ENV NEXT_PUBLIC_' "$front/Dockerfile" || true
backend_count=0
for directory in /home/netka/build/*; do
  [[ -d "$directory" ]] || continue
  for candidate in "$directory" "$directory/backend"; do
    [[ -d "$candidate/src/content-review" ]] || continue
    backend_count=$((backend_count + 1))
    printf 'BACKEND_CANDIDATE %s\n' "$candidate"
    for relative in src/content-review/content-review.entity.ts src/content-review/content-review.policy.ts src/content-review/content-review.service.ts src/course-revision/course-revision.controller.ts src/course-revision/course-revision.service.ts src/courses/courses.module.ts; do
      file="$candidate/$relative"
      if [[ -f "$file" ]]; then
        hash=$(sed 's/\r$//' "$file" | sha256sum | cut -d ' ' -f1)
        printf 'BACKEND_BASE_SOURCE %s %s\n' "$file" "$hash"
      else
        printf 'MISSING_BACKEND_BASE_SOURCE %s\n' "$file"
      fi
    done
  done
done
printf 'BACKEND_CANDIDATE_COUNT %s\n' "$backend_count"
if [[ "$backend_count" == 0 ]]; then
  printf 'BUILD_DIRECTORY_NAMES_FOR_DIAGNOSIS\n'
  for directory in /home/netka/build/*; do
    [[ ! -d "$directory" ]] || printf '%s\n' "$directory"
  done
fi
APP

ssh -o ConnectTimeout=10 nks-lms-ops 'python3 -' <<'PY'
import hashlib
import json
from pathlib import Path

root = Path('/home/netka/backups/2026-11-04')
expected = {
    'keycloak.sql': (903094, '484730ff176f9c8d6d7ab95158a4f9f2c2b3ecdaa84d7c043b70aa7f516493d8'),
    'minio-data.tar.gz': (3202693533, '40b6c081e65ecc5fa611af6649d61c1a49e2c7977a84e67c98ac55c6b4d6c36a'),
    'moodledata.tar.gz': (3039815, '38433e329aba0d9ef7637e2944b638459d48fea3a44563acc8aeddb65b529342'),
    'moodle-html.tar.gz': (235494652, 'e436fee28680f7c22a75b67739abd4db8690fa3548d471749486f0fd426ef1dc'),
    'moodle.sql': (17961374, '6b115eedece87b2493fc6f8a0a370192d1757841b437bd9b64c9c4dff1b42796'),
    'reporting.sql': (13398473, 'a3219b1cc1d8163ac20fae16f2166dcb0f078f8f46c67f97204defa527697016'),
}
manifest = json.loads((root / 'backup-manifest.json').read_text())
records = manifest.get('files', [])
if (manifest.get('backupDate') != '2026-11-04' or len(records) != len(expected)
        or {r.get('name') for r in records} != set(expected)):
    raise SystemExit('STOP: backup manifest schema/date/file set differs from supplied evidence')
for record in records:
    name = record['name']
    size, checksum = expected[name]
    if (record.get('sizeBytes'), record.get('sha256')) != (size, checksum):
        raise SystemExit('STOP: backup manifest differs from supplied evidence: ' + name)
    file = root / name
    if file.is_symlink() or file.resolve().parent != root.resolve():
        raise SystemExit('STOP: unexpected backup path')
    digest = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(4 * 1024 * 1024), b''):
            digest.update(block)
    if file.stat().st_size != size or digest.hexdigest() != checksum:
        raise SystemExit('STOP: backup size/hash mismatch: ' + name)
    print('BACKUP_HASH_OK', name, size, flush=True)
print('BACKUP_HASHES_OK 6/6; ISOLATED_RESTORE_NOT_YET_TESTED', flush=True)
PY

printf 'READ_ONLY_PREFLIGHT_COMPLETE. No remote files, images, services or database rows changed.\n'
printf 'Remaining gates: source baseline comparison, fresh backup/isolated restore, retained rollback images, release build and explicit rollout.\n'
printf 'SEND_REPORT %s/preflight.log\n' "$audit_dir"
