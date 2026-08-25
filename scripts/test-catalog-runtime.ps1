[CmdletBinding()]
param(
    [string]$BaseUrl = "http://localhost:3000",
    [string]$KeycloakContainer = "netka-keycloak",
    [string]$Realm = "netka-academy",
    [switch]$ApprovedIdentityMutation
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

# This test creates and deletes four fixed-name Keycloak identities.  Keeping
# the approval gate inside the script prevents an accidental local run from
# mutating identity state.  Passwords and tokens only live in process memory;
# no credential file is read or written and neither value is included in the
# result objects or error messages.
if (-not $ApprovedIdentityMutation) {
    throw "Identity mutation is disabled. Run only after explicit approval, with -ApprovedIdentityMutation."
}

$BaseUrl = $BaseUrl.TrimEnd("/")
$tierRoles = @("employee", "manager", "executive", "admin")
$accounts = @(
    [pscustomobject]@{ Username = "codex-catalog-e2e-employee"; Role = "employee"; FirstName = "Codex Catalog"; LastName = "Employee" },
    [pscustomobject]@{ Username = "codex-catalog-e2e-manager"; Role = "manager"; FirstName = "Codex Catalog"; LastName = "Manager" },
    [pscustomobject]@{ Username = "codex-catalog-e2e-executive"; Role = "executive"; FirstName = "Codex Catalog"; LastName = "Executive" },
    [pscustomobject]@{ Username = "codex-catalog-e2e-admin"; Role = "admin"; FirstName = "Codex Catalog"; LastName = "Admin" }
)

$created = New-Object System.Collections.Generic.List[object]
$sessions = @{}
$results = New-Object System.Collections.Generic.List[object]
$cleanupErrors = New-Object System.Collections.Generic.List[string]
$runError = $null
$kcadmConfig = "/tmp/codex-catalog-e2e-kcadm-$PID.config"

function New-RandomPassword {
    param([int]$Length = 32)

    $alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%_-"
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    $builder = New-Object System.Text.StringBuilder
    foreach ($byte in $bytes) {
        [void]$builder.Append($alphabet[$byte % $alphabet.Length])
    }
    return $builder.ToString()
}

function Invoke-DockerInput {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$InputText = ""
    )

    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $output = @($InputText | & docker @Arguments 2>&1)
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousPreference
    }
    if ($exitCode -ne 0) {
        # kcadm errors can include response bodies.  Do not echo them because
        # this harness deliberately treats all identity output as sensitive.
        throw "Keycloak administration command failed (exit $exitCode)."
    }
    return ($output -join "`n").Trim()
}

function Initialize-Kcadm {
    $bootstrap = @'
set -eu
config="$1"
admin_user="${KC_BOOTSTRAP_ADMIN_USERNAME:-${KEYCLOAK_ADMIN:-}}"
admin_password="${KC_BOOTSTRAP_ADMIN_PASSWORD:-${KEYCLOAK_ADMIN_PASSWORD:-}}"
if [ -z "$admin_user" ] || [ -z "$admin_password" ]; then
  exit 12
fi
/opt/keycloak/bin/kcadm.sh config credentials \
  --config "$config" \
  --server http://127.0.0.1:8080 \
  --realm master \
  --user "$admin_user" \
  --password "$admin_password" >/dev/null
'@
    [void](Invoke-DockerInput -Arguments @("exec", "-i", $KeycloakContainer, "/bin/sh", "-s", "--", $kcadmConfig) -InputText $bootstrap)
}

function Invoke-KcadmJson {
    param([Parameter(Mandatory = $true)][string[]]$Arguments)

    $raw = Invoke-DockerInput -Arguments (@("exec", "-i", $KeycloakContainer, "/opt/keycloak/bin/kcadm.sh") + $Arguments + @("--config", $kcadmConfig))
    if (-not $raw) { return $null }
    return $raw | ConvertFrom-Json
}

function Get-ExactKeycloakUser {
    param([Parameter(Mandatory = $true)][string]$Username)

    $matches = @(Invoke-KcadmJson -Arguments @("get", "users", "-r", $Realm, "-q", "username=$Username", "-q", "exact=true"))
    return @($matches | Where-Object { $_.username -ceq $Username })
}

function New-KeycloakTestUser {
    param([Parameter(Mandatory = $true)]$Account)

    $password = New-RandomPassword
    $body = @{
        username = $Account.Username
        firstName = $Account.FirstName
        lastName = $Account.LastName
        email = "$($Account.Username)@example.invalid"
        emailVerified = $true
        enabled = $true
        requiredActions = @()
        attributes = @{ lms_test_expires_at = @([DateTime]::UtcNow.AddDays(1).ToString("yyyy-MM-dd")) }
        credentials = @(@{ type = "password"; value = $password; temporary = $false })
    } | ConvertTo-Json -Depth 8 -Compress

    $userId = Invoke-DockerInput -Arguments @(
        "exec", "-i", $KeycloakContainer, "/opt/keycloak/bin/kcadm.sh",
        "create", "users", "-r", $Realm, "-f", "-", "-i", "--config", $kcadmConfig
    ) -InputText $body
    if (-not $userId -or $userId -notmatch '^[0-9a-fA-F-]{20,}$') {
        throw "Keycloak did not return a valid id for $($Account.Username)."
    }

    # Record ownership before the role call so cleanup still owns this exact
    # identity if role assignment fails.
    $record = [pscustomobject]@{
        Username = $Account.Username
        UserId = $userId
        Role = $Account.Role
        DisplayName = "$($Account.FirstName) $($Account.LastName)"
        Password = $password
    }
    $created.Add($record)

    [void](Invoke-DockerInput -Arguments @(
        "exec", "-i", $KeycloakContainer, "/opt/keycloak/bin/kcadm.sh",
        "add-roles", "-r", $Realm, "--uid", $userId,
        "--rolename", $Account.Role, "--config", $kcadmConfig
    ))
    return $record
}

function New-SsoSession {
    param([Parameter(Mandatory = $true)]$Identity)

    $webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $csrf = (Invoke-RestMethod "$BaseUrl/api/auth/csrf" -WebSession $webSession -TimeoutSec 15).csrfToken
    if (-not $csrf) { throw "NextAuth CSRF endpoint did not return a token." }
    $signIn = Invoke-RestMethod "$BaseUrl/api/auth/signin/keycloak" `
        -Method Post -WebSession $webSession `
        -Body @{ csrfToken = $csrf; callbackUrl = "$BaseUrl/catalog"; json = "true" } `
        -ContentType "application/x-www-form-urlencoded" -TimeoutSec 15
    $login = Invoke-WebRequest $signIn.url -WebSession $webSession -UseBasicParsing -TimeoutSec 15
    $action = [System.Net.WebUtility]::HtmlDecode(
        ([regex]::Match($login.Content, '<form[^>]+action="([^"]+)"', 'IgnoreCase')).Groups[1].Value
    )
    if (-not $action) { throw "Keycloak login form action was not found for $($Identity.Role)." }

    $callback = Invoke-WebRequest $action -Method Post -WebSession $webSession `
        -Body @{ username = $Identity.Username; password = $Identity.Password; credentialId = "" } `
        -ContentType "application/x-www-form-urlencoded" -UseBasicParsing -TimeoutSec 30
    $session = Invoke-RestMethod "$BaseUrl/api/auth/session" -WebSession $webSession -TimeoutSec 15
    if (-not $session.userId -or -not $session.accessToken) {
        throw "NextAuth did not create an authenticated session for $($Identity.Role)."
    }
    if ($session.userId -ne $Identity.UserId) {
        throw "SSO subject mismatch for $($Identity.Role)."
    }
    $heldTierRoles = @($session.roles | Where-Object { $tierRoles -contains $_ })
    if ($heldTierRoles.Count -ne 1 -or $heldTierRoles[0] -ne $Identity.Role) {
        throw "SSO role mismatch for $($Identity.Role)."
    }

    return [pscustomobject]@{
        WebSession = $webSession
        AccessToken = $session.accessToken
        UserId = $session.userId
        Role = $Identity.Role
        DisplayName = $Identity.DisplayName
        CallbackPath = $callback.BaseResponse.ResponseUri.AbsolutePath
    }
}

function Invoke-AppJson {
    param(
        [Parameter(Mandatory = $true)]$Auth,
        [Parameter(Mandatory = $true)][string]$Path,
        [ValidateSet("GET", "POST")][string]$Method = "GET",
        [object]$Body
    )

    $params = @{
        Uri = "$BaseUrl/api$Path"
        Method = $Method
        WebSession = $Auth.WebSession
        Headers = @{ Authorization = "Bearer $($Auth.AccessToken)" }
        TimeoutSec = 30
    }
    if ($PSBoundParameters.ContainsKey("Body")) {
        $params.ContentType = "application/json"
        $params.Body = $Body | ConvertTo-Json -Depth 8 -Compress
    }
    return Invoke-RestMethod @params
}

function Get-AppStatusCode {
    param(
        [Parameter(Mandatory = $true)]$Auth,
        [Parameter(Mandatory = $true)][string]$Path,
        [ValidateSet("GET", "POST")][string]$Method = "GET",
        [object]$Body
    )

    try {
        $params = @{
            Uri = "$BaseUrl/api$Path"
            Method = $Method
            WebSession = $Auth.WebSession
            Headers = @{ Authorization = "Bearer $($Auth.AccessToken)" }
            UseBasicParsing = $true
            TimeoutSec = 30
        }
        if ($PSBoundParameters.ContainsKey("Body")) {
            $params.ContentType = "application/json"
            $params.Body = $Body | ConvertTo-Json -Depth 8 -Compress
        }
        $response = Invoke-WebRequest @params
        return [int]$response.StatusCode
    } catch {
        if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
            return [int]$_.Exception.Response.StatusCode
        }
        throw
    }
}

function Assert-Equal {
    param($Actual, $Expected, [string]$Message)
    if ($Actual -ne $Expected) { throw "$Message (expected $Expected, actual $Actual)." }
}

function Assert-CatalogData {
    param(
        [Parameter(Mandatory = $true)]$Auth,
        [Parameter(Mandatory = $true)][string]$TargetUserId,
        [Parameter(Mandatory = $true)][string]$Label
    )

    $encodedTarget = [Uri]::EscapeDataString($TargetUserId)
    $courses = @(Invoke-AppJson -Auth $Auth -Path "/courses?userId=$encodedTarget")
    $enrollments = @(Invoke-AppJson -Auth $Auth -Path "/enrollments?userId=$encodedTarget")
    $profile = Invoke-AppJson -Auth $Auth -Path "/profile/$encodedTarget/summary"
    $recommendations = @(Invoke-AppJson -Auth $Auth -Path "/skill-gap/$encodedTarget/recommendations")
    if ($null -eq $profile) { throw "$Label profile summary returned null." }

    foreach ($enrollment in $enrollments) {
        if ($enrollment.userId -ne $TargetUserId) {
            throw "$Label enrollment response mixed another user's data."
        }
    }

    $visibleIds = @{}
    foreach ($course in $courses) { $visibleIds[[string]$course.courseId] = $true }
    $active = @($enrollments | Where-Object { $_.status -ne "withdrawn" -and $visibleIds.ContainsKey([string]$_.courseId) })
    $recommendedIds = @{}
    foreach ($recommendation in $recommendations) {
        if ($visibleIds.ContainsKey([string]$recommendation.courseId)) { $recommendedIds[[string]$recommendation.courseId] = $true }
    }
    $stats = [ordered]@{
        Recommended = $recommendedIds.Count
        Mandatory = @($active | Where-Object { $_.type -eq "assigned" -and $_.status -ne "passed" }).Count
        InProgress = @($active | Where-Object { $_.status -eq "in-progress" }).Count
        Completed = @($active | Where-Object { $_.status -eq "passed" }).Count
    }

    $results.Add([pscustomobject]@{
        Check = $Label
        Status = "PASS"
        Courses = $courses.Count
        Recommended = $stats.Recommended
        Mandatory = $stats.Mandatory
        InProgress = $stats.InProgress
        Completed = $stats.Completed
    })
    return [pscustomobject]@{ Courses = $courses; Enrollments = $enrollments; Recommendations = $recommendations; Stats = $stats }
}

try {
    Initialize-Kcadm

    # Fixed names make stale-account detection deterministic.  The script
    # will never adopt or delete a pre-existing identity with the same name.
    foreach ($account in $accounts) {
        $existing = @(Get-ExactKeycloakUser -Username $account.Username)
        if ($existing.Count -gt 0) {
            throw "Preflight failed: reserved test username $($account.Username) already exists; nothing was created."
        }
    }

    foreach ($account in $accounts) {
        [void](New-KeycloakTestUser -Account $account)
    }

    foreach ($identity in $created) {
        $auth = New-SsoSession -Identity $identity
        $sessions[$identity.Role] = $auth

        $catalog = Invoke-WebRequest "$BaseUrl/catalog" -WebSession $auth.WebSession -UseBasicParsing -TimeoutSec 20
        $finalPath = $catalog.BaseResponse.ResponseUri.AbsolutePath
        $expectedPath = switch ($identity.Role) {
            "employee" { "/catalog" }
            "manager" { "/manager" }
            "executive" { "/executive" }
            "admin" { "/catalog" }
        }
        Assert-Equal $finalPath $expectedPath "$($identity.Role) route authorization mismatch"
        [void](Assert-CatalogData -Auth $auth -TargetUserId $identity.UserId -Label "$($identity.Role) self")
    }

    $employee = @($created | Where-Object Role -eq "employee")[0]
    $manager = @($created | Where-Object Role -eq "manager")[0]
    $adminAuth = $sessions.admin
    $employeeAuth = $sessions.employee

    # A non-admin must not select another target through query parameters.
    $foreignId = [Uri]::EscapeDataString($manager.UserId)
    Assert-Equal (Get-AppStatusCode -Auth $employeeAuth -Path "/courses?userId=$foreignId") 403 "Non-admin cross-user course access was not blocked"
    Assert-Equal (Get-AppStatusCode -Auth $employeeAuth -Path "/enrollments?userId=$foreignId") 403 "Non-admin cross-user enrollment access was not blocked"
    Assert-Equal (Get-AppStatusCode -Auth $employeeAuth -Path "/profile/$foreignId/summary") 403 "Non-admin cross-user profile access was not blocked"
    Assert-Equal (Get-AppStatusCode -Auth $employeeAuth -Path "/skill-gap/$foreignId/recommendations") 403 "Non-admin cross-user recommendation access was not blocked"
    $results.Add([pscustomobject]@{ Check = "cross-user isolation"; Status = "PASS"; Courses = "-"; Recommended = "-"; Mandatory = "-"; InProgress = "-"; Completed = "-" })

    # Admin view-as: the same employee id is sent to every Catalog endpoint.
    $viewAs = Assert-CatalogData -Auth $adminAuth -TargetUserId $employee.UserId -Label "admin view-as employee"
    $employees = @(Invoke-AppJson -Auth $adminAuth -Path "/team/employees")
    $previewEmployee = @($employees | Where-Object { $_.userId -eq $employee.UserId })
    if ($previewEmployee.Count -ne 1 -or $previewEmployee[0].userDisplayName -ne $employee.DisplayName) {
        throw "Admin view-as employee identity/display name is inconsistent."
    }
    foreach ($nonEmployee in @($created | Where-Object Role -ne "employee")) {
        if (@($employees | Where-Object { $_.userId -eq $nonEmployee.UserId }).Count -ne 0) {
            throw "Admin view-as list contains non-employee role $($nonEmployee.Role)."
        }
    }

    # Real prerequisite enforcement: a freshly-created employee has passed no
    # course.  A published visible course with a prerequisite must therefore
    # be locked and its rejected enrollment proves the API cannot be bypassed.
    $lockedCourses = @($viewAs.Courses | Where-Object { $_.locked -eq $true -and $_.prerequisiteCourseId })
    if ($lockedCourses.Count -eq 0) {
        throw "MISSING_DEPENDENCY: no visible prerequisite-locked course exists for the temporary employee."
    }
    $locked = $lockedCourses[0]
    if (-not $locked.prerequisiteCourseCode -or -not $locked.prerequisiteCourseTitle) {
        throw "Locked course response is missing prerequisite code/title."
    }
    $blockedStatus = Get-AppStatusCode -Auth $employeeAuth -Path "/enrollments" -Method POST -Body @{
        userId = $employee.UserId
        courseId = [string]$locked.courseId
        type = "self"
        status = "in-progress"
    }
    if ($blockedStatus -lt 400 -or $blockedStatus -ge 500) {
        throw "Prerequisite enrollment bypass was not rejected with a client error (actual $blockedStatus)."
    }
    $results.Add([pscustomobject]@{ Check = "prerequisite UI contract + API block"; Status = "PASS"; Courses = "-"; Recommended = "-"; Mandatory = "-"; InProgress = "-"; Completed = "-" })
} catch {
    $runError = $_
} finally {
    # Delete only identities whose exact id+username pair was recorded by this
    # process.  A stale/pre-existing reserved name is never added to $created.
    for ($index = $created.Count - 1; $index -ge 0; $index--) {
        $identity = $created[$index]
        try {
            $current = Invoke-KcadmJson -Arguments @("get", "users/$($identity.UserId)", "-r", $Realm)
            if ($current -and $current.id -eq $identity.UserId -and $current.username -ceq $identity.Username) {
                [void](Invoke-DockerInput -Arguments @(
                    "exec", "-i", $KeycloakContainer, "/opt/keycloak/bin/kcadm.sh",
                    "delete", "users/$($identity.UserId)", "-r", $Realm, "--config", $kcadmConfig
                ))
            } elseif ($current) {
                $cleanupErrors.Add("Refused cleanup because the current id/username pair no longer matches $($identity.Username).")
            }
        } catch {
            $cleanupErrors.Add("Cleanup failed for owned identity $($identity.Username).")
        }
        $identity.Password = $null
    }
    foreach ($key in @($sessions.Keys)) {
        $sessions[$key].AccessToken = $null
    }
    try {
        [void](Invoke-DockerInput -Arguments @("exec", "-i", $KeycloakContainer, "rm", "-f", $kcadmConfig))
    } catch {
        $cleanupErrors.Add("Cleanup failed for the temporary kcadm config.")
    }
}

$results | Format-Table -AutoSize
if ($cleanupErrors.Count -gt 0) {
    foreach ($cleanupError in $cleanupErrors) { Write-Error $cleanupError }
    throw "Catalog runtime verification cleanup was incomplete."
}
if ($runError) { throw $runError }
Write-Host "DONE: authenticated Catalog SSO/API verification passed and all owned temporary identities were removed."
