<#
    dentsyslocal — one-shot legacy migration runner.

    Loads db/legacy/dental_db_v2_2.sql into a throwaway staging database,
    transforms it into dentsyslocal, reconciles the result, and drops staging.

    Run it yourself — nothing here runs automatically.

        powershell -ExecutionPolicy Bypass -File db\migrate\run.ps1

    Prerequisite: db/init/01-schema.sql has already been applied. This script
    refuses to run if dentsyslocal is missing or if its tables already hold
    rows, because patients.id and treatments.id carry explicit legacy ids and a
    second pass would collide on the primary key.
#>

[CmdletBinding()]
param(
    [string] $MySqlExe = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
    [string] $DbHost   = '127.0.0.1',
    [int]    $Port     = 3307,
    [string] $User     = 'rootdev',
    [string] $Password = 'rootdev',
    [switch] $KeepStaging
)

$ErrorActionPreference = 'Stop'

$MigrateDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DbDir      = Split-Path -Parent $MigrateDir
$DumpFile   = Join-Path $DbDir 'legacy\dental_db_v2_2.sql'

if (-not (Test-Path $MySqlExe)) { throw "mysql.exe not found at: $MySqlExe" }
if (-not (Test-Path $DumpFile)) { throw "Legacy dump not found at: $DumpFile" }

# The password goes through MYSQL_PWD rather than --password so that mysql.exe
# does not print "Using a password on the command line interface can be
# insecure" to stderr on every call. Under PowerShell 5.1 that warning is
# wrapped in an ErrorRecord and, with $ErrorActionPreference = 'Stop', aborts
# the run even though the command succeeded. It also keeps the password out of
# the process list.
$env:MYSQL_PWD = $Password

$BaseArgs = @(
    "--host=$DbHost", "--port=$Port", "--user=$User",
    '--default-character-set=utf8mb4'
)

function Invoke-Sql {
    param([string[]] $ExtraArgs, [string] $Label)
    & $MySqlExe ($BaseArgs + $ExtraArgs)
    if ($LASTEXITCODE -ne 0) { throw "$Label failed (mysql exit code $LASTEXITCODE)." }
}

function Get-Scalar {
    param([string] $Query)
    $out = & $MySqlExe ($BaseArgs + @('--skip-column-names', '--batch', '-e', $Query))
    if ($LASTEXITCODE -ne 0) { throw "Query failed: $Query" }
    return ($out | Select-Object -Last 1)
}

Write-Host ''
Write-Host '=== dentsyslocal legacy migration ===' -ForegroundColor Cyan

# --- preflight -------------------------------------------------------------
Write-Host '[0/5] Preflight...'

$dbExists = Get-Scalar "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='dentsyslocal'"
if ($dbExists -ne '1') {
    throw 'Database dentsyslocal does not exist. Apply db\init\01-schema.sql first.'
}

$existing = Get-Scalar @'
SELECT COALESCE((SELECT COUNT(*) FROM dentsyslocal.patients),0)
     + COALESCE((SELECT COUNT(*) FROM dentsyslocal.treatments),0)
     + COALESCE((SELECT COUNT(*) FROM dentsyslocal.patient_records),0)
     + COALESCE((SELECT COUNT(*) FROM dentsyslocal.users),0)
'@
if ($existing -ne '0') {
    throw "dentsyslocal already holds $existing rows. This migration runs ONCE against an empty schema. Drop and re-apply db\init\01-schema.sql if you intend to re-run it."
}

# --- 1. staging database ---------------------------------------------------
Write-Host '[1/5] Creating staging database...'
Invoke-Sql @('-e', "SOURCE $($MigrateDir -replace '\\','/')/01-create-staging.sql") '01-create-staging.sql'

# --- 2. load the dump ------------------------------------------------------
# NO_ENGINE_SUBSTITUTION only: the server's pinned sql_mode includes
# NO_ZERO_DATE, which would reject the dump's 43 '0000-00-00' values and abort.
Write-Host '[2/5] Loading legacy dump into staging (about 7 MB)...'
$loadArgs = $BaseArgs + @(
    "--init-command=SET SESSION sql_mode='NO_ENGINE_SUBSTITUTION'",
    'dentsyslocal_staging'
)
Get-Content -LiteralPath $DumpFile -Encoding UTF8 -Raw | & $MySqlExe $loadArgs
if ($LASTEXITCODE -ne 0) { throw "Loading the legacy dump failed (mysql exit code $LASTEXITCODE)." }

# --- 3. transform ----------------------------------------------------------
# Deliberately NOT relaxing sql_mode here: the target inserts run under the
# pinned strict mode so any zero date that escaped the cleanup fails loudly.
Write-Host '[3/5] Transforming staging -> dentsyslocal...'
Invoke-Sql @('-e', "SOURCE $($MigrateDir -replace '\\','/')/02-transform.sql") '02-transform.sql'

# --- 4. reconcile ----------------------------------------------------------
Write-Host '[4/5] Reconciling...'
$verify = & $MySqlExe ($BaseArgs + @('--table', '-e', "SOURCE $($MigrateDir -replace '\\','/')/03-verify.sql"))
if ($LASTEXITCODE -ne 0) { throw "03-verify.sql failed (mysql exit code $LASTEXITCODE)." }
$verify | ForEach-Object { Write-Host $_ }

if ($verify -match '\bFAIL\b') {
    Write-Host ''
    Write-Host 'Reconciliation FAILED. Staging has been left in place so you can inspect it.' -ForegroundColor Red
    exit 1
}

# --- 5. drop staging -------------------------------------------------------
if ($KeepStaging) {
    Write-Host '[5/5] -KeepStaging set; dentsyslocal_staging left in place.'
} else {
    Write-Host '[5/5] Dropping staging database...'
    Invoke-Sql @('-e', "SOURCE $($MigrateDir -replace '\\','/')/04-drop-staging.sql") '04-drop-staging.sql'
}

Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue

Write-Host ''
Write-Host 'Migration complete. Every reconciliation check passed.' -ForegroundColor Green
Write-Host 'The migrated account is "ruthbuhat" with temporary password ChangeMe!2026 — change it on first login.' -ForegroundColor Yellow
