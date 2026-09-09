# Netka Academy — Daily automated backup
#
# Backs up the 4 databases (Moodle MariaDB, Reporting Postgres, Vector Postgres,
# Keycloak Postgres) plus every active stateful Docker volume, into a dated
# folder under $BackupRoot. Old backups beyond $RetentionDays are deleted
# automatically so disk usage stays bounded.
#
# Scheduled via Windows Task Scheduler to run daily at 00:00 — see
# SYSTEM_HARDENING_PLAN.md item 2. Registered by scripts/register-backup-task.ps1.
#
# NOTE (destination): this writes to D:\LMS\backups, the SAME physical disk as
# the live Docker volumes. That protects against accidental deletion / bad
# migrations / ransomware-in-a-container, but NOT against that disk failing.
# As of 2026-08-17 that gap is closed: scripts/backup-mirror-offhost.ps1 runs
# as a second action chained after this one in the same scheduled task (see
# register-backup-task.ps1), copying each night's dated folder out to
# Z:\LMS-System-Backups\<date>\ (network share, 60-day retention there vs
# $RetentionDays local). It is a separate script/action deliberately, so a
# transient network hiccup on the Z:\ copy doesn't get logged as a failure of
# THIS local dump, which already succeeded and was verified by that point.
#
# NOTE (vector-db): netka-vector-db is running but is NOT defined in the
# current docker-compose.yml (drift discovered 2026-08-05) — it's backed up
# here anyway since it holds real data, but if the container is ever removed
# there is no compose recipe to recreate it from. Worth fixing separately.
#
# NOTE (encoding bug, found + fixed 2026-08-17 during the first real restore
# test): every .sql dump this script ever produced up to and including the
# 2026-08-14 backup was UTF-16LE (with BOM), NOT the plain UTF-8 that
# pg_dump/mariadb-dump actually write to stdout — because Windows
# PowerShell's native `>` redirection operator decodes the child process's
# stdout using the console's encoding and re-encodes it as UTF-16LE when
# writing to a file, silently corrupting every dump for `psql -f` / `mysql <`
# purposes (files existed, were non-zero-byte, and "looked fine" by every
# check this script itself ran — the corruption was only visible by actually
# trying to restore one, which had never been done before 2026-08-17).
# Fixed by dumping via Start-Process -RedirectStandardOutput instead, which
# redirects the child process's raw stdout handle straight to disk with zero
# byte reinterpretation (same mechanism `cmd.exe >` uses, just via .NET so
# secrets stay out of any shell string parsing). Old dated backup folders
# from before this fix (2026-08-05, 2026-08-14) are UTF-16LE and would need
# `Get-Content -Raw -Encoding Unicode | Set-Content -Encoding utf8` (or
# equivalent) before they could be restored — see docs/restore-runbook.md.

param(
    [switch]$SkipRetentionCleanup
)

$ErrorActionPreference = "Stop"

$BackupRoot    = "D:\LMS\backups"
$RetentionDays = 14
$Date          = Get-Date -Format "yyyy-MM-dd"
$Dest          = Join-Path $BackupRoot $Date
$LogFile       = Join-Path $BackupRoot "backup.log"
$BackupStartedAt = (Get-Date).ToUniversalTime()

function Log($msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line
}

# Runs an external command and redirects its RAW stdout bytes straight to
# $OutFile via the OS, with no PowerShell text decode/re-encode round trip
# (that round trip via `>`/Out-File is exactly what silently corrupted every
# .sql dump before 2026-08-17 — see NOTE above). Arguments are passed as an
# array (never interpolated into a shell string), so secrets like
# MYSQL_PWD=... in $ArgumentList never go through a shell parser.
function Invoke-DumpToFile($Description, [string[]]$ArgumentList, $OutFile) {
    Log $Description
    $errFile = "$OutFile.stderr.log"
    $p = Start-Process -FilePath "docker" -ArgumentList $ArgumentList `
        -RedirectStandardOutput $OutFile -RedirectStandardError $errFile `
        -NoNewWindow -Wait -PassThru
    if ($p.ExitCode -ne 0) {
        $errText = if (Test-Path $errFile) { (Get-Content $errFile -Raw) } else { "" }
        throw "$Description failed (exit $($p.ExitCode)): $errText"
    }
    # stderr file is almost always empty on success - don't leave clutter
    # sitting in the dated backup folder next to the real dump files.
    if ((Test-Path $errFile) -and (Get-Item $errFile).Length -eq 0) {
        Remove-Item $errFile -Force
    }
}

function Invoke-VolumeArchive($Description, $VolumeName, $ArchiveName) {
    Log $Description
    docker run --rm -v "${VolumeName}:/from:ro" -v "${Dest}:/to" alpine `
        sh -c "tar czf /to/$ArchiveName -C /from ."
    if ($LASTEXITCODE -ne 0) { throw "$Description failed (exit $LASTEXITCODE)" }
}

try {
    New-Item -ItemType Directory -Path $Dest -Force | Out-Null
    Log "=== Backup started -> $Dest ==="

    # Password read at runtime from .secrets/moodle-db.env rather than
    # hardcoded here — avoids a second plaintext copy going stale every
    # time the credential is rotated (see incident: netka-moodle-db
    # password rotated 2026-08-11 after leaking into agent transcripts).
    $moodleEnvFile = Join-Path $PSScriptRoot "..\.secrets\moodle-db.env"
    $moodlePw = (Get-Content $moodleEnvFile | Where-Object { $_ -match '^MARIADB_PASSWORD=' }) -replace '^MARIADB_PASSWORD=', ''
    if (-not $moodlePw) { throw "Could not read MARIADB_PASSWORD from $moodleEnvFile" }
    Invoke-DumpToFile "Dumping Moodle DB (MariaDB)..." `
        @('exec', '-e', "MYSQL_PWD=$moodlePw", 'netka-moodle-db', 'mariadb-dump', '-u', 'moodle', 'moodle') `
        "$Dest\moodle.sql"

    Invoke-DumpToFile "Dumping Reporting DB (Postgres)..." `
        @('exec', 'netka-reporting-db', 'pg_dump', '-U', 'lms', 'lms_reporting') `
        "$Dest\reporting.sql"

    try {
        $vectorState = docker inspect --format '{{.State.Running}}' netka-vector-db 2>$null
    } catch {
        $vectorState = $null
    }
    if ($vectorState -eq 'true') {
        Invoke-DumpToFile "Dumping Vector DB (Postgres)..." `
            @('exec', 'netka-vector-db', 'pg_dump', '-U', 'lms', 'lms_vectors') `
            "$Dest\vector.sql"
    } else {
        Log "Skipping optional Vector DB dump because netka-vector-db is not running."
    }

    Invoke-DumpToFile "Dumping Keycloak DB (Postgres)..." `
        @('exec', 'netka-keycloak-db', 'pg_dump', '-U', 'keycloak', 'keycloak') `
        "$Dest\keycloak.sql"

    Invoke-VolumeArchive "Archiving MinIO data volume..." "lms-project_minio_data" "minio-data.tar.gz"
    Invoke-VolumeArchive "Archiving Moodle application volume..." "lms-project_moodle_data" "moodle-html.tar.gz"
    Invoke-VolumeArchive "Archiving Moodle file-data volume..." "lms-project_moodledata_data" "moodledata.tar.gz"
    Invoke-VolumeArchive "Archiving retained Redis data volume..." "lms-project_redis_data" "redis-data.tar.gz"
    Invoke-VolumeArchive "Archiving retained Keycloak rollback volume..." "lms-project_keycloak_data" "keycloak-data.tar.gz"

    Get-ChildItem $Dest | ForEach-Object {
        if ($_.Length -eq 0) { throw "Backup file $($_.Name) is empty - treating as a failed backup" }
    }

    $manifestFiles = Get-ChildItem $Dest -File | Sort-Object Name | ForEach-Object {
        [ordered]@{
            name = $_.Name
            sizeBytes = $_.Length
            sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        }
    }
    $manifest = [ordered]@{
        schemaVersion = 1
        backupDate = $Date
        startedAtUtc = $BackupStartedAt.ToString("o")
        completedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
        files = @($manifestFiles)
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $Dest "backup-manifest.json") -Encoding UTF8

    $totalSize = "{0:N1} MB" -f ((Get-ChildItem $Dest | Measure-Object Length -Sum).Sum / 1MB)
    Log "=== Backup completed successfully: $Dest ($totalSize) ==="

    if ($SkipRetentionCleanup) {
        Log "Retention cleanup skipped for this operator-requested backup run."
    } else {
        Get-ChildItem $BackupRoot -Directory -ErrorAction SilentlyContinue | Where-Object {
            $_.Name -match '^\d{4}-\d{2}-\d{2}$' -and
            [datetime]::ParseExact($_.Name, 'yyyy-MM-dd', $null) -lt (Get-Date).AddDays(-$RetentionDays)
        } | ForEach-Object {
            Log "Removing backup older than $RetentionDays days: $($_.FullName)"
            Remove-Item $_.FullName -Recurse -Force
        }
    }
}
catch {
    Log "!!! BACKUP FAILED: $_"
    exit 1
}
