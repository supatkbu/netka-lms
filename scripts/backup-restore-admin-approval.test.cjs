// Offline RESTORE-block regression tests. No SSH, real Docker, secrets or live data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(__dirname, 'backup-restore-admin-approval.sh'), 'utf8');
const restore = source.split("<<'RESTORE'\n")[1]?.split('\nRESTORE\n')[0];
assert(restore, 'RESTORE block must exist');
const bash = 'C:/Program Files/Git/bin/bash.exe';
const base = fs.mkdtempSync(path.join(root, 'tmp', 'restore-helper-test-'));
const unix = p => p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => '/' + d.toLowerCase());
const fakeDocker = `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$CASE_DIR/docker-calls.txt"
if [[ "$1 $2" == 'image inspect' ]]; then echo sha256:fixture; exit 0; fi
if [[ "$1 $2" == 'container inspect' ]]; then exit 1; fi
if [[ "$1" == run ]]; then
  [[ " $* " == *' -e PGDATA=/var/lib/postgresql/custom '* ]] || { echo 'Missing explicit PGDATA' >&2; exit 91; }
  echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  exit 0
fi
if [[ "$1" == inspect ]]; then
  if [[ "$*" == *'netka.release-restore'* ]]; then echo "$RUN_ID"; exit 0; fi
  if [[ "$*" == *NetworkMode* ]]; then [[ "$SCENARIO" == bad-network ]] && echo bridge || echo none; exit 0; fi
  if [[ "$*" == *PortBindings* ]]; then echo null; exit 0; fi
  if [[ "$*" == *Tmpfs* ]]; then echo rw,size=1g; exit 0; fi
fi
if [[ "$1" == exec ]]; then
  if [[ "$*" == *' printenv PGDATA'* ]]; then
    [[ "$SCENARIO" == bad-pgdata ]] && echo /unexpected || echo /var/lib/postgresql/custom
    exit 0
  fi
  if [[ "$*" == *' sh -c '* ]]; then exit 0; fi
  if [[ "$*" == *' pg_restore '* ]]; then
    cat >/dev/null
    [[ "$SCENARIO" != restore-error ]] || exit 92
    exit 0
  fi
  if [[ "$*" == *' psql '* ]]; then
    if [[ "$*" == *'-c SELECT 1'* ]]; then echo 1; exit 0; fi
    cat >/dev/null
    [[ "$SCENARIO" == bad-counts ]] && printf 'example\\t2\\n' || printf 'example\\t1\\n'
    exit 0
  fi
fi
if [[ "$1" == stop ]]; then touch "$CASE_DIR/stopped"; exit 0; fi
echo 'Unexpected fake docker call' >&2
exit 93
`;
let passed = 0;
for (const scenario of ['ok', 'restore-error', 'bad-network', 'bad-pgdata', 'bad-counts']) {
  const dir = path.join(base, scenario);
  const run = 'admin-approval-20261104T100115Z-940';
  const backup = path.join(dir, run);
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.mkdirSync(backup);
  fs.writeFileSync(path.join(dir, 'bin', 'docker'), fakeDocker);
  fs.writeFileSync(path.join(dir, 'bin', 'python3'), '#!/usr/bin/env bash\nprintf fixture-only-not-a-live-secret\n');
  const metadata = 'IMAGE=postgres@sha256:fe03a7605299a34ddf5e4f285dff78c3d7190a576b3c6b46f2fcff69f4bffd54\nUSER=lms\nDATABASE=lms_reporting\nPGDATA=/var/lib/postgresql/custom\n';
  const fixtures = { 'reporting.dump': 'offline fixture', 'source-before.tsv': 'example\t1\n', 'source-after.tsv': 'example\t1\n', 'metadata.txt': metadata };
  const sums = [];
  for (const [name, contents] of Object.entries(fixtures)) {
    fs.writeFileSync(path.join(backup, name), contents);
    sums.push(crypto.createHash('sha256').update(contents).digest('hex') + '  ' + name);
  }
  fs.writeFileSync(path.join(backup, 'SHA256SUMS'), sums.join('\n') + '\n');
  const body = restore.replace('directory="/home/netka/restore-tests/$run"', 'directory="$CASE_DIR/$run"');
  const runner = path.join(dir, 'run.sh');
  fs.writeFileSync(runner, `#!/usr/bin/env bash\nexport PATH="$CASE_DIR/bin:$PATH"\n${body}\n`);
  const result = spawnSync(bash, [unix(runner), run], {
    env: { ...process.env, CASE_DIR: unix(dir), SCENARIO: scenario, RUN_ID: run },
    encoding: 'utf8', timeout: 15000,
  });
  const output = (result.stdout || '') + (result.stderr || '');
  const calls = fs.readFileSync(path.join(dir, 'docker-calls.txt'), 'utf8');
  if (scenario === 'ok') {
    assert.equal(result.status, 0, `ok must succeed: ${output}`);
    assert.match(output, /RESTORE_COUNTS_OK 1 public tables/);
  } else {
    assert.notEqual(result.status, 0, `${scenario} must fail closed`);
    assert.doesNotMatch(output, /RESTORE_COUNTS_OK/);
  }
  assert(fs.existsSync(path.join(dir, 'stopped')), `${scenario}: owned test container must be stopped`);
  assert(!calls.split('\n').some(line => /^(?:rm|service|volume|network)\b/.test(line)), 'No destructive/service calls');
  if (['bad-network', 'bad-pgdata'].includes(scenario)) assert.doesNotMatch(calls, /exec .*pg_restore/);
  passed++;
  console.log('PASS', scenario);
}
console.log(`${passed}/5 offline RESTORE tests passed; fixtures: ${base}`);
