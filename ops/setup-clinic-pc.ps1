<#
    dentsyslocal — one-time setup for the CLINIC PC.

    Run once, elevated, after cloning the repo and copying the legacy .sql
    dump onto the machine:

        powershell -ExecutionPolicy Bypass -File ops\setup-clinic-pc.ps1

    THIS DOES NOT RUN ON A DEVELOPMENT MACHINE. It changes the wifi to a
    Private network, opens firewall ports, sets MySQL to start automatically
    and installs two Windows services. All of that is correct on a clinic PC
    that never leaves one network, and wrong on a laptop that visits cafes.
    Known dev machines are blocked by name below.

    Safe to re-run. Prerequisites already present are skipped, an existing
    .env is never overwritten (that would rotate the JWT secrets and sign
    every staff member out), and the migration refuses to run twice on its own.

    Everything is logged to C:\DentsysLocal\logs\setup-<timestamp>.log so a
    failure on site can be read afterwards.
#>

[CmdletBinding()]
param(
    # Machines this must never run on, by hostname. The dev laptop is here so
    # an accidental double-click cannot reconfigure its network.
    [string[]] $BlockedMachines = @('AVEN-JVGX9C3'),

    [string] $MySqlExe   = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
    [string] $DataRoot   = 'C:\DentsysLocal',
    [string] $DbUser     = 'rootdev',
    [string] $DbPassword = 'rootdev',
    [int]    $DbPort     = 3307,

    # Skips the test restore in the backup phase. Don't.
    [switch] $SkipRestoreVerify
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ApiDir   = Join-Path $RepoRoot 'api-dentsyslocal'
$WebDir   = Join-Path $RepoRoot 'next-dentsyslocal'
$LogDir   = Join-Path $DataRoot 'logs'
$Storage  = Join-Path $DataRoot 'storage'
$Backups  = Join-Path $DataRoot 'backups'

$script:LogFile = $null

function Write-Log {
    param([string] $Message, [string] $Level = 'INFO')
    $line = "{0}  {1,-5}  {2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Message
    switch ($Level) {
        'STEP' { Write-Host "`n=== $Message ===" -ForegroundColor Cyan }
        'WARN' { Write-Host "  ! $Message" -ForegroundColor Yellow }
        'FAIL' { Write-Host "  X $Message" -ForegroundColor Red }
        'OK'   { Write-Host "  + $Message" -ForegroundColor Green }
        default { Write-Host "    $Message" }
    }
    if ($script:LogFile) { Add-Content -LiteralPath $script:LogFile -Value $line -Encoding utf8 }
}

function Invoke-MySql {
    param([string] $Sql, [string] $Database = '')
    $prev = $env:MYSQL_PWD
    $env:MYSQL_PWD = $DbPassword
    try {
        $args = @('-h', '127.0.0.1', '-P', $DbPort, '-u', $DbUser, '--batch', '--skip-column-names')
        if ($Database) { $args += @('-D', $Database) }
        $args += @('-e', $Sql)
        $out = & $MySqlExe @args
        if ($LASTEXITCODE -ne 0) { throw "mysql exited $LASTEXITCODE for: $Sql" }
        return $out
    } finally {
        $env:MYSQL_PWD = $prev
    }
}

function Test-Command { param([string] $Name) return [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

# ---------------------------------------------------------------------------
# GUARD — wrong machine, wrong privileges
# ---------------------------------------------------------------------------

if ($BlockedMachines -contains $env:COMPUTERNAME) {
    throw @"

REFUSING TO RUN on '$env:COMPUTERNAME' — this is a listed development machine.

This script sets the active network to Private, opens inbound firewall ports,
sets MySQL to start automatically and installs two Windows services. That is
correct on the clinic PC and wrong on a laptop that joins other networks.

If this really is the clinic PC and the name is a coincidence, re-run with:
    -BlockedMachines @()
"@
}

$isAdmin = ([Security.Principal.WindowsPrincipal] `
    [Security.Principal.WindowsIdentity]::GetCurrent()
).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Not elevated. Re-run from an Administrator PowerShell window." }

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = Join-Path $LogDir ("setup-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

$lanIp = (Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1).IPAddress

Write-Host ""
Write-Host "  dentsyslocal — clinic PC setup" -ForegroundColor White
Write-Host "  machine : $env:COMPUTERNAME"
Write-Host "  address : $lanIp"
Write-Host "  log     : $script:LogFile"
Write-Host ""
$answer = Read-Host "  Set this machine up as the clinic PC? Type YES to continue"
if ($answer -ne 'YES') { Write-Host "  Cancelled. Nothing was changed."; exit 1 }

Write-Log "Setup started on $env:COMPUTERNAME ($lanIp)"

# ---------------------------------------------------------------------------
# 1. PREFLIGHT
# ---------------------------------------------------------------------------
Write-Log 'Preflight' 'STEP'

if (Test-Command 'node') {
    $nodeVer = (& node --version).TrimStart('v')
    Write-Log "Node $nodeVer present" 'OK'
    if ([version]($nodeVer -split '-')[0] -lt [version]'20.19.0') {
        throw "Node $nodeVer is too old. Next.js 16 needs 20.19+."
    }
} else {
    Write-Log 'Node not found — installing via winget'
    if (-not (Test-Command 'winget')) { throw "winget unavailable. Install Node.js 20.19+ manually, then re-run." }
    & winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements --silent
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not (Test-Command 'node')) { throw "Node still not on PATH. Open a new shell and re-run." }
    Write-Log 'Node installed' 'OK'
}

if (Test-Command 'nssm') {
    Write-Log 'NSSM present' 'OK'
} else {
    Write-Log 'NSSM not found — installing via winget'
    & winget install --id NSSM.NSSM -e --accept-package-agreements --accept-source-agreements --silent
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not (Test-Command 'nssm')) { throw "NSSM still not on PATH. Open a new shell and re-run." }
    Write-Log 'NSSM installed' 'OK'
}

# MySQL is verified, never installed — its setup needs deliberate choices
# (port 3307, the rootdev account) that are safer made by hand than scripted.
if (-not (Get-Service -Name 'MySQL84' -ErrorAction SilentlyContinue)) {
    throw @"
MySQL 8.4 (service 'MySQL84') is not installed.

Install it before re-running:
  1. https://dev.mysql.com/downloads/mysql/  — MySQL 8.4 LTS, Windows MSI
  2. During setup choose port $DbPort (NOT the 3306 default)
  3. Create the account '$DbUser' with password '$DbPassword'
  4. Confirm the service is named exactly 'MySQL84'
"@
}
if (-not (Test-Path -LiteralPath $MySqlExe)) { throw "mysql.exe not found at: $MySqlExe" }
Write-Log 'MySQL 8.4 present' 'OK'

# The legacy dump is carried in by hand — it is patient data and is not in the
# repo. Accept it at the repo root and move it where the migration expects it.
$dumpTarget = Join-Path $RepoRoot 'db\legacy\dental_db_v2_2.sql'
if (-not (Test-Path -LiteralPath $dumpTarget)) {
    $loose = Get-ChildItem -LiteralPath $RepoRoot -Filter '*.sql' -File -ErrorAction SilentlyContinue |
             Where-Object { $_.Name -like '*dental*' } | Select-Object -First 1
    if ($loose) {
        New-Item -ItemType Directory -Force -Path (Split-Path $dumpTarget) | Out-Null
        Move-Item -LiteralPath $loose.FullName -Destination $dumpTarget
        Write-Log "Moved $($loose.Name) into db\legacy\" 'OK'
    } else {
        throw "Legacy dump not found. Copy dental_db_v2_2.sql to the repo root or db\legacy\, then re-run."
    }
} else {
    Write-Log 'Legacy dump in place' 'OK'
}

New-Item -ItemType Directory -Force -Path $Storage, $Backups | Out-Null
Write-Log "Data root ready at $DataRoot" 'OK'

# ---------------------------------------------------------------------------
# 2. DATABASE
# ---------------------------------------------------------------------------
Write-Log 'Database' 'STEP'

& (Join-Path $PSScriptRoot 'apply-my-ini.ps1')
Set-Service -Name 'MySQL84' -StartupType Automatic
Write-Log 'MySQL84 set to start automatically' 'OK'

$bind = (Invoke-MySql "SELECT @@bind_address").Trim()
$tz   = (Invoke-MySql "SELECT @@time_zone").Trim()
if ($bind -ne '127.0.0.1') { throw "bind_address is '$bind', expected 127.0.0.1 — the database would be on the wifi." }
if ($tz -ne '+08:00')      { throw "time_zone is '$tz', expected +08:00." }
Write-Log "Verified bind_address=$bind time_zone=$tz" 'OK'

$hasDb = (Invoke-MySql "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='dentsyslocal'").Trim()
if ($hasDb -eq '0') {
    Get-ChildItem -LiteralPath (Join-Path $RepoRoot 'db\init') -Filter '*.sql' | Sort-Object Name | ForEach-Object {
        Write-Log "Applying $($_.Name)"
        $env:MYSQL_PWD = $DbPassword
        & $MySqlExe '-h' '127.0.0.1' '-P' $DbPort '-u' $DbUser '-e' "source $($_.FullName.Replace('\','/'))"
        if ($LASTEXITCODE -ne 0) { throw "Failed applying $($_.Name)" }
    }
    Write-Log 'Schema applied' 'OK'
} else {
    Write-Log 'Database already exists — skipping schema' 'WARN'
}

$patients = (Invoke-MySql "SELECT COUNT(*) FROM patients" 'dentsyslocal').Trim()
if ($patients -eq '0') {
    Write-Log 'Running legacy migration (this takes a few minutes)'
    & (Join-Path $RepoRoot 'db\migrate\run.ps1') -MySqlExe $MySqlExe -Port $DbPort -User $DbUser -Password $DbPassword
    $patients = (Invoke-MySql "SELECT COUNT(*) FROM patients" 'dentsyslocal').Trim()
} else {
    Write-Log "Patients already migrated ($patients rows) — skipping" 'WARN'
}
Write-Log "Patients: $patients" 'OK'
if ([int]$patients -ne 14497) { Write-Log "Expected 14497 patients, found $patients — reconcile before go-live." 'WARN' }

# ---------------------------------------------------------------------------
# 3. APPLICATION
# ---------------------------------------------------------------------------
Write-Log 'Application' 'STEP'

$envFile = Join-Path $ApiDir '.env'
if (Test-Path -LiteralPath $envFile) {
    Write-Log '.env already exists — left untouched (regenerating would sign everyone out)' 'WARN'
} else {
    # Fresh secrets per machine. A dev secret shipped to the clinic would let
    # anyone holding the repo forge a valid login.
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes); $jwt = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    $rng.GetBytes($bytes); $jwtRefresh = -join ($bytes | ForEach-Object { $_.ToString('x2') })

    # NEXT_PUBLIC_API_URL is deliberately absent. The frontend derives the API
    # host from window.location at runtime; pinning it is what caused the
    # login loop, and writing it here would ship that bug to the clinic.
    $content = @"
NODE_ENV=production
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=$DbPort
DB_USER=$DbUser
DB_PASSWORD=$DbPassword
DB_NAME=dentsyslocal
JWT_SECRET=$jwt
JWT_REFRESH_SECRET=$jwtRefresh
STORAGE_ROOT=$Storage
"@
    Set-Content -LiteralPath $envFile -Value $content -Encoding utf8
    Write-Log '.env written with freshly generated JWT secrets' 'OK'
}

foreach ($d in @($ApiDir, $WebDir)) {
    Write-Log "npm ci in $(Split-Path $d -Leaf)"
    Push-Location $d
    try {
        & npm ci
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed in $d" }
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed in $d" }
    } finally { Pop-Location }
    Write-Log "$(Split-Path $d -Leaf) installed and built" 'OK'
}

# ---------------------------------------------------------------------------
# 4. CLINIC PASSWORD
# ---------------------------------------------------------------------------
Write-Log 'Clinic sign-in password' 'STEP'
Write-Log 'The account ships with a temporary password. Set the real one now.'

$pw1 = Read-Host '  New password for user ''ruthbuhat''' -AsSecureString
$pw2 = Read-Host '  Type it again' -AsSecureString
$p1 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pw1))
$p2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pw2))
if ($p1 -ne $p2)      { throw "Passwords did not match. Re-run the script." }
if ($p1.Length -lt 8) { throw "Use at least 8 characters." }

# Hashed by the same bcrypt the API verifies with, so cost and format match.
$hashScript = 'const b=require("bcrypt");process.stdout.write(b.hashSync(process.argv[1],12));'
Push-Location $ApiDir
try { $hash = & node -e $hashScript $p1 } finally { Pop-Location }
if (-not $hash -or -not $hash.StartsWith('$2')) { throw "bcrypt hashing failed." }

$escaped = $hash.Replace("\", "\\").Replace("'", "\'")
Invoke-MySql "UPDATE users SET password_hash='$escaped' WHERE username='ruthbuhat'" 'dentsyslocal' | Out-Null
Write-Log 'Password updated' 'OK'
$p1 = $null; $p2 = $null

# ---------------------------------------------------------------------------
# 5. SERVICES
# ---------------------------------------------------------------------------
Write-Log 'Windows services' 'STEP'

$nodeExe = (Get-Command node).Source
$npmCmd  = (Get-Command npm).Source

function Install-DentsysService {
    param([string] $Name, [string] $Exe, [string] $Arguments, [string] $WorkDir)

    if (Get-Service -Name $Name -ErrorAction SilentlyContinue) {
        & nssm stop $Name confirm 2>&1 | Out-Null
        & nssm remove $Name confirm 2>&1 | Out-Null
        Write-Log "Removed existing service $Name"
    }
    & nssm install $Name $Exe $Arguments
    & nssm set $Name AppDirectory $WorkDir
    & nssm set $Name Start SERVICE_AUTO_START
    & nssm set $Name AppExit Default Restart
    & nssm set $Name AppRestartDelay 5000
    & nssm set $Name AppThrottle 10000
    & nssm set $Name AppStdout (Join-Path $LogDir "$Name.out.log")
    & nssm set $Name AppStderr (Join-Path $LogDir "$Name.err.log")
    & nssm set $Name AppRotateFiles 1
    & nssm start $Name
    Write-Log "$Name installed and started" 'OK'
}

Install-DentsysService -Name 'DentsysLocalApi' -Exe $nodeExe -Arguments 'dist\server.js' -WorkDir $ApiDir
Install-DentsysService -Name 'DentsysLocalWeb' -Exe $npmCmd  -Arguments 'run start'      -WorkDir $WebDir

# ---------------------------------------------------------------------------
# 6. NETWORK
# ---------------------------------------------------------------------------
Write-Log 'Network' 'STEP'

Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Public' } | ForEach-Object {
    Write-Log "Network '$($_.Name)' is Public — firewall rules would not apply" 'WARN'
    Set-NetConnectionProfile -InterfaceAlias $_.InterfaceAlias -NetworkCategory Private
    Write-Log "Set '$($_.Name)' to Private" 'OK'
}

& (Join-Path $PSScriptRoot 'configure-firewall.ps1')

$mysqlOpen = Get-NetFirewallPortFilter -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq "$DbPort" } |
    ForEach-Object { $_ | Get-NetFirewallRule -ErrorAction SilentlyContinue } |
    Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' }
if ($mysqlOpen) { Write-Log "Port $DbPort is open in the firewall — it must not be. Remove that rule." 'FAIL' }
else { Write-Log "MySQL $DbPort correctly not exposed" 'OK' }

# ---------------------------------------------------------------------------
# 7. BACKUPS
# ---------------------------------------------------------------------------
Write-Log 'Backups' 'STEP'

$backupScript = Join-Path $PSScriptRoot 'backup.ps1'
$action  = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$backupScript`""
$trigger = New-ScheduledTaskTrigger -Daily -At 8pm
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName 'DentsysLocal Backup' -Action $action -Trigger $trigger `
    -Principal $principal -Force | Out-Null
Write-Log 'Daily backup task registered for 8pm' 'OK'

& $backupScript
Write-Log 'First backup taken' 'OK'

if (-not $SkipRestoreVerify) {
    $latest = Get-ChildItem -LiteralPath (Join-Path $Backups 'db') -Filter '*.sql' -ErrorAction SilentlyContinue |
              Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $latest) { throw "No backup file produced — do not go live without a working backup." }

    Invoke-MySql "DROP DATABASE IF EXISTS dentsyslocal_restoretest; CREATE DATABASE dentsyslocal_restoretest" | Out-Null
    $env:MYSQL_PWD = $DbPassword
    & $MySqlExe '-h' '127.0.0.1' '-P' $DbPort '-u' $DbUser 'dentsyslocal_restoretest' '-e' "source $($latest.FullName.Replace('\','/'))"
    $restored = (Invoke-MySql "SELECT COUNT(*) FROM patients" 'dentsyslocal_restoretest').Trim()
    Invoke-MySql "DROP DATABASE dentsyslocal_restoretest" | Out-Null

    if ($restored -ne $patients) { throw "Restore test FAILED: backup has $restored patients, live has $patients." }
    Write-Log "Restore verified — $restored patients read back from the backup" 'OK'
}

# ---------------------------------------------------------------------------
# 8. SMOKE TEST
# ---------------------------------------------------------------------------
Write-Log 'Smoke test' 'STEP'
Start-Sleep -Seconds 5

foreach ($svc in @('DentsysLocalApi', 'DentsysLocalWeb')) {
    $s = Get-Service -Name $svc
    if ($s.Status -eq 'Running') { Write-Log "$svc running" 'OK' } else { Write-Log "$svc is $($s.Status)" 'FAIL' }
}

try {
    $h = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -UseBasicParsing -TimeoutSec 20
    Write-Log "API health $($h.StatusCode)" 'OK'
} catch { Write-Log "API health check failed: $_" 'FAIL' }

try {
    $w = Invoke-WebRequest -Uri "http://${lanIp}:3000/login" -UseBasicParsing -TimeoutSec 40
    Write-Log "Web login page $($w.StatusCode) at http://${lanIp}:3000" 'OK'
} catch { Write-Log "Web check failed: $_" 'FAIL' }

Write-Host ""
Write-Host "  Setup complete." -ForegroundColor Green
Write-Host ""
Write-Host "  Staff browse to:  http://${lanIp}:3000"
Write-Host "  Log:              $script:LogFile"
Write-Host ""
Write-Host "  STILL TO DO BY HAND:" -ForegroundColor Yellow
Write-Host "   1. Reserve $lanIp for this PC on the router (DHCP reservation)."
Write-Host "      If the address moves, every bookmark breaks."
Write-Host "   2. Reboot, DO NOT log in, then load the app from a phone."
Write-Host "      That is the only proof the services start at boot."
Write-Host "   3. Confirm MySQL is unreachable from that phone on port $DbPort."
Write-Host "   4. Put the real clinic name, address and phone in"
Write-Host "      next-dentsyslocal\src\lib\clinic.ts — printed statements"
Write-Host "      currently carry a placeholder."
Write-Host ""

Write-Log 'Setup complete'
