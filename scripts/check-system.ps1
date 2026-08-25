$ErrorActionPreference = "Stop"

$ProjectDir = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectDir

function Test-TcpPort([int]$Port) {
    $client = New-Object Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        if (-not $async.AsyncWaitHandle.WaitOne(1500)) { return $false }
        $client.EndConnect($async)
        return $true
    }
    catch { return $false }
    finally { $client.Close() }
}

function Assert-Equal($Actual, $Expected, [string]$Message) {
    if ($Actual -ne $Expected) {
        throw "$Message (expected=$Expected actual=$Actual)"
    }
}

docker compose config --quiet
if ($LASTEXITCODE -ne 0) { throw "docker compose config validation failed" }

$composeText = Get-Content (Join-Path $ProjectDir "docker-compose.yml") -Raw
$imageRefs = [regex]::Matches($composeText, '(?m)^\s+image:\s+(\S+)') | ForEach-Object { $_.Groups[1].Value }
foreach ($imageRef in $imageRefs) {
    # Images built by this Compose project are deliberately tagged :local.
    # Digest pinning applies to pulled external images, not local build output.
    if ($imageRef -match ':local$') { continue }
    if ($imageRef -notmatch '@sha256:[a-f0-9]{64}$') {
        throw "External image is not pinned by immutable digest: $imageRef"
    }
}

$monitoringVolumes = docker volume ls --format '{{.Name}}' | Where-Object { $_ -like 'lms-monitoring_*' }
if ($monitoringVolumes) {
    throw "Retired Monitoring volumes still exist: $($monitoringVolumes -join ', ')"
}

$containers = @(
    "netka-frontend", "netka-backend", "netka-keycloak", "netka-keycloak-db",
    "netka-moodle", "netka-moodle-db", "netka-minio", "netka-redis",
    "netka-reporting-db", "netka-vector-db"
)

foreach ($container in $containers) {
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $state = docker inspect --format '{{.State.Status}}' $container 2>$null
        $health = docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' $container 2>$null
        if ($state -eq "running" -and $health -eq "healthy") {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $ready) {
        throw "$container did not become healthy within 120 seconds (state=$state health=$health)"
    }
}

$endpoints = @(
    "http://localhost:3000/login",
    "http://localhost:8080/",
    "http://localhost:8081/realms/netka-academy",
    "http://localhost:9001/"
)
foreach ($url in $endpoints) {
    $response = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 15
    Assert-Equal $response.StatusCode 200 "$url failed"
}

# Port 9000 is intentionally published on loopback for browser-native video
# Range requests to short-lived MinIO presigned URLs. It must be reachable on
# localhost, while backend and Redis remain Docker-network-only.
foreach ($port in @(3000, 8080, 8081, 9000, 9001)) {
    Assert-Equal (Test-TcpPort $port) $true "Required localhost port $port is closed"
}
foreach ($port in @(4000, 6379)) {
    Assert-Equal (Test-TcpPort $port) $false "Internal-only port $port is exposed on the host"
}
$minioBinding = docker port netka-minio 9000/tcp
if ($minioBinding -notmatch '^127\.0\.0\.1:\d+$') {
    throw "MinIO S3 API must bind to loopback only (actual=$minioBinding)"
}

$backendHealth = docker exec netka-frontend wget -qO- http://backend:4000/
if ($LASTEXITCODE -ne 0 -or $backendHealth -notmatch '"status":"ok"') {
    throw "Frontend cannot reach Backend over the Docker network"
}
docker exec netka-backend wget -qO- http://minio:9000/minio/health/live | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Backend cannot reach MinIO" }
Assert-Equal (docker exec netka-redis redis-cli ping) "PONG" "Redis ping failed"

if ($env:RUN_SSO_SMOKE -eq "true") {
    & (Join-Path $PSScriptRoot "test-sso-smoke.ps1")
} else {
    Write-Host "SSO smoke test skipped (set RUN_SSO_SMOKE=true when the migration test account is ready)."
}

Write-Host "All automated system checks passed."
