# Netka Academy — register the daily backup as a Windows Task Scheduler job
#
# Run this ONCE (as the same Windows user that normally has docker CLI access)
# to (re)create the "NetkaAcademy-DailyBackup" scheduled task that runs
# scripts/backup-daily.ps1 every night at 00:05, immediately followed by
# scripts/backup-mirror-offhost.ps1 (copies that night's dump out to
# Z:\LMS-System-Backups — see that script's header for why it's a separate
# action instead of folded into backup-daily.ps1). Task Scheduler runs
# multiple actions on one task strictly in order, so the mirror only
# starts once the local dump/verify step has fully finished.
#
# IMPORTANT: registering an S4U-logon scheduled task (no stored password,
# runs whether or not the user is logged in) requires the account running
# THIS script to be a local Administrator — Task Scheduler denies
# Register-ScheduledTask/Set-ScheduledTask AND the raw ITaskService COM
# RegisterTaskDefinition call with E_ACCESSDENIED (0x80070005) for S4U
# registration from a non-admin token, even though the resulting task
# itself only runs with Limited rights. Verified 2026-08-17: schtasks.exe
# CAN create a task as a non-admin, but only with LogonType=Interactive
# (i.e. "run only when user is logged on"), which does NOT meet the
# "runs unattended overnight" requirement here - so that is not an
# acceptable workaround, just a fallback fact worth knowing.
#
# Safe to re-run: it unregisters any existing task of the same name first,
# so re-running this after an edit to the trigger/action just replaces it
# cleanly instead of creating duplicates.
#
# NOTE: uses LogonType S4U (no stored password, no admin prompt) so it can
# run whether or not the user is interactively logged in, without needing to
# store a Windows account password anywhere. This requires the account to
# have the "Log on as a batch job" right, which is granted automatically by
# Register-ScheduledTask for the account creating the task.

$ErrorActionPreference = "Stop"

$TaskName        = "NetkaAcademy-DailyBackup"
$ScriptPath      = Join-Path $PSScriptRoot "backup-daily.ps1"
$MirrorScriptPath = Join-Path $PSScriptRoot "backup-mirror-offhost.ps1"

if (-not (Test-Path $ScriptPath)) {
    throw "backup-daily.ps1 not found at $ScriptPath"
}
if (-not (Test-Path $MirrorScriptPath)) {
    throw "backup-mirror-offhost.ps1 not found at $MirrorScriptPath"
}

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Removing existing task '$TaskName' before re-registering..."
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

$Action1 = New-ScheduledTaskAction -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`""

$Action2 = New-ScheduledTaskAction -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$MirrorScriptPath`""

$Action = @($Action1, $Action2)

$Trigger = New-ScheduledTaskTrigger -Daily -At 00:05

$Settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -DontStopOnIdleEnd `
    -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 10)

$Principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger `
    -Settings $Settings -Principal $Principal `
    -Description "Runs scripts/backup-daily.ps1 nightly to dump Moodle/Reporting/Vector/Keycloak DBs and MinIO data to D:\LMS\backups, then scripts/backup-mirror-offhost.ps1 to copy that dump to Z:\LMS-System-Backups. See SYSTEM_HARDENING_PLAN.md item 2." `
    | Out-Null

Write-Host "Registered scheduled task '$TaskName' -> daily at 00:05 running $ScriptPath then $MirrorScriptPath"
Get-ScheduledTask -TaskName $TaskName | Format-List TaskName, State
