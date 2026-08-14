$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$compose = Get-Content (Join-Path $root "docker-compose.yml") -Raw

$violations = @()
if ($compose -match '(?m)^\s+(?:[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|ACCESS_KEY)[A-Z0-9_]*):\s*\S+') {
  $violations += "docker-compose.yml contains an inline credential assignment"
}
if ($compose -match '(?m)^\s*image:\s*[^@\r\n]+:(?:latest|edge)\s*$') {
  $violations += "docker-compose.yml contains an unpinned latest/edge image"
}

$frontendDockerfile = Get-Content (Join-Path $root "frontend/Dockerfile") -Raw
$backendDockerfile = Get-Content (Join-Path $root "backend/Dockerfile") -Raw
if ($frontendDockerfile -notmatch '/\.next/standalone') { $violations += "frontend image is not using Next standalone output" }
if ($frontendDockerfile -notmatch 'USER node') { $violations += "frontend runtime is not using the non-root node user" }
if ($frontendDockerfile -notmatch 'npm ci' -or $backendDockerfile -notmatch 'npm ci') {
  $violations += "Dockerfiles must install from package-lock.json with npm ci"
}

if ($violations.Count -gt 0) {
  $violations | ForEach-Object { Write-Error $_ }
  exit 1
}

Write-Output "Repository policy checks passed."
