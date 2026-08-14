# Netka Academy — Daily automated backup
#
# Backs up the 4 databases (Moodle MariaDB, Reporting Postgres, Vector Postgres,
# Keycloak Postgres) plus MinIO object storage, into a dated
# folder under $BackupRoot. Old backups beyond $RetentionDays are deleted
# automatically so disk usage stays bounded.
#
# Scheduled via Windows Task Scheduler to run daily at 00:00 — see
# SYSTEM_HARDENING_PLAN.md item 2. Registered by scripts/register-backup-task.ps1.
#
# NOTE (destination): this currently writes to D:\LMS\backups, the SAME physical
# disk as the live Docker volumes. That protects against accidental deletion /
# bad migrations / ransomware-in-a-container, but NOT against that disk failing.
# SYSTEM_HARDENING_PLAN.md item 2 recommends also mirroring this folder to
# Z:\Backup Staff (or offsite) — revisit when convenient.
#
# NOTE (vector-db): netka-vector-db is running but is NOT defined in the
# current docker-compose.yml (drift discovered 2026-08-05) — it's backed up
# here anyway since it holds real data, but if the container is ever removed
# there is no compose recipe to recreate it from. Worth fixing separately.

$ErrorActionPreference = "Stop"

$BackupRoot    = "D:\LMS\backups"
$RetentionDays = 14
$Date          = Get-Date -Format "yyyy-MM-dd"
$Dest          = Join-Path $BackupRoot $Date
$LogFile       = Join-Path $BackupRoot "backup.log"

function Log($msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line
}

try {
    New-Item -ItemType Directory -Path $Dest -Force | Out-Null
    Log "=== Backup started -> $Dest ==="

    Log "Dumping Moodle DB (MariaDB)..."
    # Password read at runtime from .secrets/moodle-db.env rather than
    # hardcoded here — avoids a second plaintext copy going stale every
    # time the credential is rotated (see incident: netka-moodle-db
    # password rotated 2026-08-11 after leaking into agent transcripts).
    $moodleEnvFile = Join-Path $PSScriptRoot "..\.secrets\moodle-db.env"
    $moodlePw = (Get-Content $moodleEnvFile | Where-Object { $_ -match '^MARIADB_PASSWORD=' }) -replace '^MARIADB_PASSWORD=', ''
    if (-not $moodlePw) { throw "Could not read MARIADB_PASSWORD from $moodleEnvFile" }
    docker exec -e MYSQL_PWD=$moodlePw netka-moodle-db mariadb-dump -u moodle moodle > "$Dest\moodle.sql"
    if ($LASTEXITCODE -ne 0) { throw "Moodle DB dump failed (exit $LASTEXITCODE)" }

    Log "Dumping Reporting DB (Postgres)..."
    docker exec netka-reporting-db pg_dump -U lms lms_reporting > "$Dest\reporting.sql"
    if ($LASTEXITCODE -ne 0) { throw "Reporting DB dump failed (exit $LASTEXITCODE)" }

    Log "Dumping Vector DB (Postgres)..."
    docker exec netka-vector-db pg_dump -U lms lms_vectors > "$Dest\vector.sql"
    if ($LASTEXITCODE -ne 0) { throw "Vector DB dump failed (exit $LASTEXITCODE)" }

    Log "Dumping Keycloak DB (Postgres)..."
    docker exec netka-keycloak-db pg_dump -U keycloak keycloak > "$Dest\keycloak.sql"
    if ($LASTEXITCODE -ne 0) { throw "Keycloak DB dump failed (exit $LASTEXITCODE)" }

    Log "Archiving MinIO data volume..."
    docker run --rm -v lms-project_minio_data:/from:ro -v "${Dest}:/to" alpine sh -c "tar czf /to/minio-data.tar.gz -C /from ."
    if ($LASTEXITCODE -ne 0) { throw "MinIO backup failed (exit $LASTEXITCODE)" }

    Get-ChildItem $Dest | ForEach-Object {
        if ($_.Length -eq 0) { throw "Backup file $($_.Name) is empty - treating as a failed backup" }
    }

    $totalSize = "{0:N1} MB" -f ((Get-ChildItem $Dest | Measure-Object Length -Sum).Sum / 1MB)
    Log "=== Backup completed successfully: $Dest ($totalSize) ==="

    Get-ChildItem $BackupRoot -Directory -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match '^\d{4}-\d{2}-\d{2}$' -and
        [datetime]::ParseExact($_.Name, 'yyyy-MM-dd', $null) -lt (Get-Date).AddDays(-$RetentionDays)
    } | ForEach-Object {
        Log "Removing backup older than $RetentionDays days: $($_.FullName)"
        Remove-Item $_.FullName -Recurse -Force
    }
}
catch {
    Log "!!! BACKUP FAILED: $_"
    exit 1
}
