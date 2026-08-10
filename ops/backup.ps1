<#
    dentsyslocal — backup.

    Registered by ops/setup-clinic-pc.ps1 as a daily scheduled task running as
    SYSTEM. Safe to run by hand at any time.

    Backs up BOTH halves. A mysqldump on its own restores every patient with
    all of their x-rays missing, which is not a restore.

    The app connects as rootdev and can run DDL, so nothing at the database
    level stops a bad migration from dropping a table. This is the thing
    standing between that and losing 14,497 patients.
#>

[CmdletBinding()]
param(
    [string] $DataRoot     = 'C:\DentsysLocal',
    [string] $MySqlDumpExe = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe',
    [string] $DbUser       = 'rootdev',
    [string] $DbPassword   = 'rootdev',
    [int]    $DbPort       = 3307,
    [string] $Database     = 'dentsyslocal',

    # Nightly dumps of a ~15k-patient database are small; a month is cheap
    # insurance against damage that is not noticed the same day.
    [int]    $KeepDays     = 30
)

$ErrorActionPreference = 'Stop'

$Storage   = Join-Path $DataRoot 'storage'
$BackupDb  = Join-Path $DataRoot 'backups\db'
$BackupFs  = Join-Path $DataRoot 'backups\storage'
$LogFile   = Join-Path $DataRoot 'logs\backup.log'
$stamp     = Get-Date -Format 'yyyyMMdd-HHmmss'

New-Item -ItemType Directory -Force -Path $BackupDb, $BackupFs, (Split-Path $LogFile) | Out-Null

function Write-Log {
    param([string] $Message)
    $line = "{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Write-Host $line
    Add-Content -LiteralPath $LogFile -Value $line -Encoding utf8
}

Write-Log "--- backup started ---"

# --- Database ---------------------------------------------------------------
# --single-transaction takes a consistent snapshot without locking the clinic
# out mid-appointment. MYSQL_PWD avoids the password appearing in the process
# list and avoids mysqldump's stderr warning tripping $ErrorActionPreference.
$dumpFile = Join-Path $BackupDb "$Database-$stamp.sql"
$prev = $env:MYSQL_PWD
$env:MYSQL_PWD = $DbPassword
try {
    & $MySqlDumpExe '-h' '127.0.0.1' '-P' $DbPort '-u' $DbUser `
        '--single-transaction' '--routines' '--events' '--default-character-set=utf8mb4' `
        '--result-file' $dumpFile $Database
    if ($LASTEXITCODE -ne 0) { throw "mysqldump exited $LASTEXITCODE" }
} finally { $env:MYSQL_PWD = $prev }

$sizeMb = [math]::Round((Get-Item $dumpFile).Length / 1MB, 2)
Write-Log "Database dumped: $(Split-Path $dumpFile -Leaf) (${sizeMb} MB)"

# --- Patient files ----------------------------------------------------------
# /MIR mirrors, so this stays incremental as the x-ray tree grows. Exit codes
# below 8 are informational in robocopy — only 8+ is a real failure.
if (Test-Path -LiteralPath $Storage) {
    & robocopy $Storage $BackupFs /MIR /R:2 /W:2 /NFL /NDL /NP /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }
    $files = (Get-ChildItem -LiteralPath $BackupFs -Recurse -File -ErrorAction SilentlyContinue).Count
    Write-Log "Patient files mirrored: $files file(s)"
} else {
    Write-Log "No storage directory yet — nothing to mirror"
}

# --- Retention --------------------------------------------------------------
# Only the dumps are pruned. The file mirror is a mirror, not a history.
$cutoff = (Get-Date).AddDays(-$KeepDays)
$old = Get-ChildItem -LiteralPath $BackupDb -Filter '*.sql' | Where-Object { $_.LastWriteTime -lt $cutoff }
foreach ($f in $old) {
    Remove-Item -LiteralPath $f.FullName -Force
    Write-Log "Pruned old dump: $($f.Name)"
}

$free = [math]::Round((Get-PSDrive -Name ($DataRoot.Substring(0,1))).Free / 1GB, 1)
Write-Log "Backup complete. Free space on $($DataRoot.Substring(0,2)) — ${free} GB"
if ($free -lt 5) { Write-Log "WARNING: under 5 GB free. X-rays will stop saving when this fills." }
