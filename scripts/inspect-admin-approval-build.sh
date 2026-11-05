#!/usr/bin/env bash
# Read-only: public frontend settings and build inputs, no secrets or service updates.
set -euo pipefail
cd /d/LMS/wt-exec-overdue
audit_dir="/d/LMS/.Codex/backups/admin-course-approval/build-settings-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$audit_dir"
exec > >(tee "$audit_dir/build-settings.log") 2>&1
ssh -o ConnectTimeout=10 nks-lms-app 'bash -s' <<'REMOTE'
set -euo pipefail
mapfile -t ids < <(docker ps --filter label=com.docker.swarm.service.name=netka_frontend --format '{{.ID}}')
[[ ${#ids[@]} == 1 ]] || { echo 'STOP: expected one running frontend'; exit 1; }
cid=${ids[0]}
[[ "$(docker inspect --format '{{.Config.Image}}' "$cid")" == netka-lms-frontend:nlg-adminpreview4-20261104 ]] || { echo 'STOP: frontend image changed'; exit 1; }
docker exec -i "$cid" node - <<'NODE'
const fs = require('fs');
const path = require('path');
const keys = ['NEXT_PUBLIC_API_URL','NEXT_PUBLIC_KEYCLOAK_ISSUER','NEXT_PUBLIC_SUPPORT_URL','NEXT_PUBLIC_UI_V2','MINIO_PUBLIC_ENDPOINT','MINIO_PUBLIC_PORT','MINIO_PUBLIC_USE_SSL','MEDIA_ORIGINS','ENABLE_HSTS','PUBLIC_HTTPS'];
const safe = value => {
  if (/https?:\/\/[^\s/]+:[^\s/]+@|[?&](?:token|key|sig|secret|password)=/i.test(value)) throw new Error('Unexpected credential shape in public setting; value not printed');
  return value;
};
const env = Object.fromEntries(keys.filter(key=>Object.hasOwn(process.env,key)).map(key=>[key,safe(process.env[key])]));
console.log('PUBLIC_RUNTIME_ENV', JSON.stringify(env));
const files = ['/app/.next/routes-manifest.json','/app/.next/required-server-files.json'];
for (const file of files) {
  if (!fs.existsSync(file)) { console.log('MISSING_BUILD_METADATA', file); continue; }
  const data = JSON.parse(fs.readFileSync(file,'utf8'));
  if (file.endsWith('/routes-manifest.json')) {
    console.log('COMPILED_REWRITES', safe(JSON.stringify(data.rewrites)));
    const allowed = new Set(['Content-Security-Policy','Strict-Transport-Security','X-Frame-Options','X-Content-Type-Options','Referrer-Policy','Permissions-Policy']);
    console.log('COMPILED_SECURITY_HEADERS', safe(JSON.stringify((data.headers||[]).map(route=>({source:route.source,headers:(route.headers||[]).filter(h=>allowed.has(h.key))})))));
  } else {
    const buildEnv = data.config?.env || {};
    console.log('PUBLIC_COMPILED_CONFIG_ENV', JSON.stringify(Object.fromEntries(keys.filter(key=>Object.hasOwn(buildEnv,key)).map(key=>[key,safe(String(buildEnv[key]))]))));
  }
}
const defaults = new Set();
const issuers = new Set();
function walk(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory,{withFileTypes:true})) {
    const full = path.join(directory,entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!entry.isFile() || !/\.(?:js|html)$/.test(entry.name) || fs.statSync(full).size > 12*1024*1024) continue;
    const text = fs.readFileSync(full,'utf8');
    for (const match of text.matchAll(/m!==\\?"v1\\?"&&\\?"(all|optin|off)\\?"===\\?"all\\?"/g)) defaults.add(match[1]);
    for (const match of text.matchAll(/https?:\/\/[^\s"'<>\\]+\/realms\/[^\s"'<>\\]+/g)) {
      try { const url = new URL(match[0]); if (!url.username && !url.password && !url.search) issuers.add(url.href); } catch {}
    }
  }
}
walk('/app/.next/server');
walk('/app/.next/static');
console.log('COMPILED_UI_DEFAULT_CANDIDATES', JSON.stringify([...defaults]));
console.log('COMPILED_PUBLIC_ISSUER_CANDIDATES_NOT_PROOF_OF_BUILD_ARG', JSON.stringify([...issuers]));
NODE
for root in /home/netka/build/health-0652a65-backend /home/netka/build/nlg-adminpreview4-20261104-frontend; do
  printf 'BUILD_INPUT_DIRECTORY %s\n' "$root"
  sha256sum "$root/Dockerfile" "$root/.dockerignore" "$root/package.json" "$root/package-lock.json"
done
REMOTE
printf 'READ_ONLY_BUILD_SETTINGS_COMPLETE. No build or deployment performed.\n'
printf 'SEND_REPORT %s/build-settings.log\n' "$audit_dir"
