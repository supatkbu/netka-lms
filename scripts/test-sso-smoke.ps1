$ErrorActionPreference = "Stop"

$ProjectDir = Split-Path -Parent $PSScriptRoot
$BaseUrl = if ($env:LMS_SSO_BASE_URL) { $env:LMS_SSO_BASE_URL.TrimEnd("/") } else { "http://localhost:3000" }
$username = $env:SSO_SMOKE_USERNAME
$password = $env:SSO_SMOKE_PASSWORD
$CredentialFile = Join-Path $ProjectDir ".secrets\sso-smoke.env"

if (-not $username -or -not $password) {
    if (-not (Test-Path $CredentialFile)) {
        throw "Set SSO_SMOKE_USERNAME and SSO_SMOKE_PASSWORD, or create the local-only credential file: $CredentialFile"
    }

    $config = @{}
    Get-Content $CredentialFile | ForEach-Object {
        if ($_ -match '^([^=]+)=(.*)$') {
            $config[$Matches[1]] = $Matches[2]
        }
    }
    $username = $config.SSO_SMOKE_USERNAME
    $password = $config.SSO_SMOKE_PASSWORD
}

if (-not $username -or -not $password) {
    throw "SSO_SMOKE_USERNAME or SSO_SMOKE_PASSWORD is missing"
}

$webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$csrf = (Invoke-RestMethod "$BaseUrl/api/auth/csrf" -WebSession $webSession -TimeoutSec 15).csrfToken
$signIn = Invoke-RestMethod "$BaseUrl/api/auth/signin/keycloak" `
    -Method Post `
    -WebSession $webSession `
    -Body @{ csrfToken = $csrf; callbackUrl = "$BaseUrl/dashboard"; json = "true" } `
    -ContentType "application/x-www-form-urlencoded" `
    -TimeoutSec 15

$login = Invoke-WebRequest $signIn.url -WebSession $webSession -UseBasicParsing -TimeoutSec 15
$action = [System.Net.WebUtility]::HtmlDecode(
    ([regex]::Match($login.Content, '<form[^>]+action="([^"]+)"', 'IgnoreCase')).Groups[1].Value
)
if (-not $action) {
    throw "Keycloak login form action not found"
}

$callback = Invoke-WebRequest $action `
    -Method Post `
    -WebSession $webSession `
    -Body @{
        username = $username
        password = $password
        credentialId = ""
    } `
    -ContentType "application/x-www-form-urlencoded" `
    -UseBasicParsing `
    -TimeoutSec 30

$callbackPath = $callback.BaseResponse.ResponseUri.AbsolutePath
if ($callbackPath -ne "/dashboard") {
    throw "Keycloak authentication did not complete; verify that the configured smoke-test identity exists and is enabled"
}

$session = Invoke-RestMethod "$BaseUrl/api/auth/session" -WebSession $webSession -TimeoutSec 15
if (-not $session.userId -or -not $session.accessToken) {
    throw "NextAuth session or access token was not created after a successful Keycloak callback"
}

$dashboard = Invoke-WebRequest "$BaseUrl/dashboard" -WebSession $webSession -UseBasicParsing -TimeoutSec 15
$courses = Invoke-WebRequest "$BaseUrl/api/courses" `
    -WebSession $webSession `
    -Headers @{ Authorization = "Bearer $($session.accessToken)" } `
    -UseBasicParsing `
    -TimeoutSec 20

$result = [pscustomobject]@{
    AuthorizationCodeCompleted = $callback.BaseResponse.ResponseUri.AbsolutePath -eq "/dashboard"
    NextAuthSession = $true
    Role = $session.roles -join ","
    DashboardStatus = $dashboard.StatusCode
    DashboardReached = $dashboard.BaseResponse.ResponseUri.AbsolutePath -eq "/dashboard"
    ProtectedAPIStatus = $courses.StatusCode
    SessionError = $session.error
}

$result | Format-List

if (-not $result.AuthorizationCodeCompleted -or
    -not $result.DashboardReached -or
    $result.ProtectedAPIStatus -ne 200 -or
    $result.SessionError) {
    throw "SSO smoke test failed"
}
