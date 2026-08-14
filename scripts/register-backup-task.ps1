# Netka Academy — register the daily backup as a Windows Task Scheduler job
#
# Run this ONCE (as the same Windows user that normally has docker CLI access)
# to (re)create the "NetkaAcademy-DailyBackup" scheduled task that runs
# scripts/backup-daily.ps1 every night at 00:05.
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

$TaskName   = "NetkaAcademy-DailyBackup"
$ScriptPath = Join-Path $PSScriptRoot "backup-daily.ps1"

if (-not (Test-Path $ScriptPath)) {
    throw "backup-daily.ps1 not found at $ScriptPath"
}

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Removing existing task '$TaskName' before re-registering..."
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

$Action = New-ScheduledTaskAction -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`""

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
    -Description "Runs scripts/backup-daily.ps1 nightly to dump Moodle/Reporting/Vector/Keycloak DBs and MinIO data to D:\LMS\backups. See SYSTEM_HARDENING_PLAN.md item 2." `
    | Out-Null

Write-Host "Registered scheduled task '$TaskName' -> daily at 00:05 running $ScriptPath"
Get-ScheduledTask -TaskName $TaskName | Format-List TaskName, State
