# Netka Academy — Off-host backup mirror
#
# Copies (does NOT move) the most recent local dated backup folder from
# D:\LMS\backups\<date>\ (produced by scripts\backup-daily.ps1) out to a
# dedicated folder on the Z:\ network share (\\10.1.1.71\File Share\Netka2),
# so a single-disk/single-host failure doesn't take out both the live
# system AND its only backup at the same time.
#
# Chained AFTER backup-daily.ps1 via the scheduled task (see
# register-backup-task.ps1 — two actions in the same task, run in order:
# backup-daily.ps1 first, then this script). Deliberately a SEPARATE
# script rather than appended into backup-daily.ps1: a transient network/
# share outage here should not cause the nightly LOCAL backup to be
# logged/treated as a failure (that dump already completed and verified
# fine by the time this runs) — this script fails independently and logs
# its own outcome to its own log file.
#
# NOTE: this mirrors whatever the newest local dated folder is; it assumes
# backup-daily.ps1 already ran successfully and verified its own output
# non-zero-byte before this runs (which is why it's chained after, not
# run standalone on a separate schedule).
#
# Z:\LMS-System-Backups is a NEW, dedicated folder created specifically
# for this — NOT "Z:\Backup Staff" (that's unrelated per-employee personal
# file storage on the same share). Do not redirect this elsewhere without
# updating README.txt in that folder too.

param(
    [string]$LocalBackupRoot     = $(if ($env:LMS_BACKUP_LOCAL_ROOT) { $env:LMS_BACKUP_LOCAL_ROOT } else { "D:\LMS\backups" }),
    [string]$RemoteRoot          = $(if ($env:LMS_BACKUP_REMOTE_ROOT) { $env:LMS_BACKUP_REMOTE_ROOT } else { "Z:\LMS-System-Backups" }),
    [int]$RemoteRetentionDays    = $(if ($env:LMS_BACKUP_REMOTE_RETENTION_DAYS) { [int]$env:LMS_BACKUP_REMOTE_RETENTION_DAYS } else { 60 })
)

# register-backup-task.ps1 calls this script with no arguments, so the
# defaults above (or the LMS_BACKUP_* environment variables, if set on the
# machine) are what actually run nightly - passing -RemoteRoot etc.
# explicitly only matters for manual/one-off invocations.

$ErrorActionPreference = "Stop"

$LogFile = Join-Path $LocalBackupRoot "backup-mirror.log"

function Log($msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line
}

try {
    if (-not (Test-Path $RemoteRoot)) {
        throw "Z:\ destination '$RemoteRoot' not reachable/does not exist - is the network share mounted?"
    }

    # Pick the newest local dated backup folder (matches backup-daily.ps1's
    # own YYYY-MM-DD naming), not necessarily "today" in case this runs
    # standalone / retried after midnight rollover.
    $latest = Get-ChildItem $LocalBackupRoot -Directory -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match '^\d{4}-\d{2}-\d{2}$'
    } | Sort-Object Name -Descending | Select-Object -First 1

    if (-not $latest) {
        throw "No dated backup folder found under $LocalBackupRoot to mirror"
    }

    $Date   = $latest.Name
    $Source = $latest.FullName
    $Dest   = Join-Path $RemoteRoot $Date

    Log "=== Mirror started: $Source -> $Dest ==="

    New-Item -ItemType Directory -Path $Dest -Force | Out-Null
    Copy-Item -Path (Join-Path $Source '*') -Destination $Dest -Recurse -Force

    # Verify: every file that exists locally must exist on Z: with the
    # same size and be non-zero-byte - same bar as backup-daily.ps1's own
    # local verification, just applied to the copy.
    $sourceFiles = Get-ChildItem $Source -File
    foreach ($f in $sourceFiles) {
        $destFile = Join-Path $Dest $f.Name
        if (-not (Test-Path $destFile)) {
            throw "Mirror verification failed: $($f.Name) missing at $Dest"
        }
        $destLen = (Get-Item $destFile).Length
        if ($destLen -eq 0) {
            throw "Mirror verification failed: $($f.Name) is 0 bytes at $Dest"
        }
        if ($destLen -ne $f.Length) {
            throw "Mirror verification failed: $($f.Name) size mismatch (local $($f.Length) vs Z: $destLen)"
        }
        $sourceHash = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash
        $destHash = (Get-FileHash -LiteralPath $destFile -Algorithm SHA256).Hash
        if ($sourceHash -ne $destHash) {
            throw "Mirror verification failed: $($f.Name) SHA256 mismatch"
        }
    }

    $totalSize = "{0:N1} MB" -f ((Get-ChildItem $Dest | Measure-Object Length -Sum).Sum / 1MB)
    Log "=== Mirror completed successfully: $Dest ($totalSize, $($sourceFiles.Count) files verified) ==="

    # Retention on Z: - same pattern as backup-daily.ps1's local cleanup,
    # just a longer window since off-host space is abundant (2+ TB free).
    Get-ChildItem $RemoteRoot -Directory -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match '^\d{4}-\d{2}-\d{2}$' -and
        [datetime]::ParseExact($_.Name, 'yyyy-MM-dd', $null) -lt (Get-Date).AddDays(-$RemoteRetentionDays)
    } | ForEach-Object {
        Log "Removing off-host backup older than $RemoteRetentionDays days: $($_.FullName)"
        Remove-Item $_.FullName -Recurse -Force
    }
}
catch {
    Log "!!! MIRROR FAILED: $_"
    exit 1
}
