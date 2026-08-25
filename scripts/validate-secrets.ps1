param([switch]$HardenAcl)
$ErrorActionPreference = "Stop"
$secretDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.secrets"))
$required = @{
  "backend.env" = @("PG_PASSWORD","KEYCLOAK_ADMIN_PASSWORD","MINIO_SECRET_KEY")
  "frontend.env" = @("NEXTAUTH_SECRET","KEYCLOAK_CLIENT_SECRET")
  "keycloak-admin.env" = @("KEYCLOAK_ADMIN_PASSWORD")
  "keycloak.env" = @("POSTGRES_PASSWORD","KC_DB_PASSWORD")
  "minio.env" = @("MINIO_ROOT_PASSWORD")
  "moodle-db.env" = @("MARIADB_PASSWORD","MARIADB_ROOT_PASSWORD")
  "reporting-db.env" = @("POSTGRES_PASSWORD")
  "vector-db.env" = @("POSTGRES_PASSWORD")
}

$errors = [Collections.Generic.List[string]]::new()
foreach ($entry in $required.GetEnumerator()) {
  $path = Join-Path $secretDir $entry.Key
  if (!(Test-Path -LiteralPath $path)) { $errors.Add("missing file: $($entry.Key)"); continue }
  $values = @{}
  foreach ($line in Get-Content -LiteralPath $path) {
    if ($line -match '^([A-Za-z_][A-Za-z0-9_]*)=(.*)$') { $values[$matches[1]] = $matches[2] }
  }
  foreach ($key in $entry.Value) {
    if (!$values.ContainsKey($key) -or [string]::IsNullOrWhiteSpace($values[$key])) { $errors.Add("$($entry.Key): missing/empty $key") }
    elseif ($values[$key] -match '^(changeme|password|secret|admin|example|replace_me)$') { $errors.Add("$($entry.Key): insecure placeholder in $key") }
  }
}

$tracked = git -C (Join-Path $PSScriptRoot "..") ls-files -- .secrets 2>$null
if ($tracked) { $errors.Add("real .secrets files are tracked by git") }

if ($HardenAcl) {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls $secretDir /inheritance:r /grant:r "${identity}:(OI)(CI)F" "SYSTEM:(OI)(CI)F" "Administrators:(OI)(CI)F" | Out-Null
  if ($LASTEXITCODE -ne 0) { $errors.Add("failed to harden NTFS ACL") }
}

if ($errors.Count) { $errors | ForEach-Object { Write-Error $_ }; exit 1 }
Write-Host "Secret validation passed: required values exist, placeholders rejected, .secrets is not tracked."
if (!$HardenAcl) { Write-Host "ACL unchanged. Run with -HardenAcl during the production-machine cutover." }
