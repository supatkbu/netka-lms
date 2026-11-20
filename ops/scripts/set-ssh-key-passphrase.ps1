# Adds a passphrase to the SSH keys used for the Netka prod nodes and loads them into ssh-agent.
# Run in an ELEVATED PowerShell (needed once to enable the Windows ssh-agent service).
# The passphrase is typed by you, never stored in this file. Keep it in your password manager.
#
# Impact: keys with a passphrase cannot be used by BatchMode ssh (Claude agents, scripts) unless
# ssh-agent already holds them. The script loads them into the agent; after a reboot, run
# `ssh-add` on the keys again unless AddKeysToAgent is set in ~/.ssh/config.

$ErrorActionPreference = 'Stop'
$ssh = Join-Path $env:USERPROFILE '.ssh'
$keys = 'nks-lms-proxy_ed25519', 'netka_lms_mgmt_ed25519', 'pd_hub_prod_ed25519', 'ndpp_viriyah_ed25519'
$backup = Join-Path $ssh ("key-backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))

Set-Service ssh-agent -StartupType Automatic
Start-Service ssh-agent

$p1 = Read-Host 'New passphrase' -AsSecureString
$p2 = Read-Host 'Repeat passphrase' -AsSecureString
$a = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p1))
$b = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p2))
if ($a -ne $b -or $a.Length -lt 12) { throw 'Passphrases differ or are shorter than 12 characters.' }

New-Item -ItemType Directory -Path $backup | Out-Null
foreach ($k in $keys) {
    $path = Join-Path $ssh $k
    Copy-Item $path (Join-Path $backup $k)
    # '""' (not '') because Windows PowerShell 5.1 drops an empty-string argument to native programs
    & ssh-keygen.exe -p -f $path -P '""' -N $a | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "ssh-keygen failed for $k (restore from $backup)" }
    # Full path: Git for Windows puts its own ssh-add first on PATH, and that one cannot reach the Windows ssh-agent.
    & "$env:SystemRoot\System32\OpenSSH\ssh-add.exe" $path
}
Write-Host "Done. Unencrypted backups are in $backup - delete that folder once you have confirmed ssh works."
Write-Host 'Test: ssh nks-lms-proxy hostname'
