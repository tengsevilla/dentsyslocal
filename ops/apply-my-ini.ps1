# apply-my-ini.ps1 — sync my.ini with db/dentsyslocal.cnf
#
# MUST RUN ELEVATED. my.ini grants write access only to SYSTEM and Administrators.
#
# Idempotent: re-running replaces the managed block rather than stacking duplicates.
# Only settings that differ from the MySQL installer's defaults are written; port,
# sql-mode, default-storage-engine and max_allowed_packet are already correct in my.ini
# and are left alone. innodb_buffer_pool_size is deliberately not managed here — the
# .cnf documents 1G for the clinic PC and the 128M default as fine for a dev laptop.

$ErrorActionPreference = 'Stop'

$MyIni   = 'C:\ProgramData\MySQL\MySQL Server 8.4\my.ini'
$Service = 'MySQL84'
$MysqlEx = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'

# --- Preconditions -----------------------------------------------------------

$isAdmin = ([Security.Principal.WindowsPrincipal] `
    [Security.Principal.WindowsIdentity]::GetCurrent()
).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    throw "Not elevated. Re-run this script from an Administrator PowerShell window."
}
if (-not (Test-Path -LiteralPath $MyIni)) {
    throw "my.ini not found at $MyIni"
}

# --- Backup ------------------------------------------------------------------

$backup = "$MyIni.bak-$(Get-Date -Format yyyyMMdd-HHmmss)"
Copy-Item -LiteralPath $MyIni -Destination $backup
Write-Host "Backed up to $backup"

# --- Build the managed block -------------------------------------------------

$begin = '# --- BEGIN dentsyslocal (managed - see db/dentsyslocal.cnf) ---'
$end   = '# --- END dentsyslocal ---'

$block = @"
$begin
# Source of truth: <workspace>/db/dentsyslocal.cnf. Do not hand-edit these lines —
# edit that file and re-run ops/apply-my-ini.ps1. See db/README.md.
bind-address            = 127.0.0.1
default-time-zone       = '+08:00'
character-set-server    = utf8mb4
collation-server        = utf8mb4_0900_ai_ci
skip-name-resolve
local_infile            = 0
$end
"@ -replace "`r`n", "`n" -replace "`n", "`r`n"

# --- Rewrite the file --------------------------------------------------------
# my.ini is UTF-8 without BOM (there is a U+2212 in one of the stock comments) and
# uses CRLF. Both must be preserved or MySQL may fail to parse it.

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$text = [System.IO.File]::ReadAllText($MyIni, $utf8NoBom)

# Drop any previous managed block so repeat runs stay clean.
$pattern = [regex]::Escape($begin) + '.*?' + [regex]::Escape($end) + '(\r\n)?'
$text = [regex]::Replace($text, $pattern, '', 'Singleline')

# Anchor on the [mysqld] port line specifically — 'port=3307' also appears under
# [client], and inserting there would put server settings in the wrong section.
$anchor = "# The TCP/IP Port the MySQL Server will listen on`r`nport=3307"
if ($text -notmatch [regex]::Escape($anchor)) {
    throw "Anchor comment not found in my.ini — inspect the file by hand; nothing was changed."
}

$text = $text.Replace($anchor, "$anchor`r`n`r`n$block")
[System.IO.File]::WriteAllText($MyIni, $text, $utf8NoBom)
Write-Host "my.ini updated."

# --- Restart and verify ------------------------------------------------------

Write-Host "Restarting $Service ..."
Restart-Service -Name $Service
Start-Sleep -Seconds 3

$svc = Get-Service -Name $Service
if ($svc.Status -ne 'Running') {
    Write-Warning "$Service did not come back up. Restore with:"
    Write-Warning "  Copy-Item -LiteralPath '$backup' -Destination '$MyIni' -Force; Start-Service $Service"
    throw "$Service status is $($svc.Status)"
}

Write-Host "`nVerifying:"
& $MysqlEx -h 127.0.0.1 -P 3307 -u rootdev -p -e `
    "SELECT @@port, @@bind_address, @@time_zone, @@collation_server, @@default_storage_engine, @@sql_mode\G"

Write-Host "`nExpect: port 3307, bind_address 127.0.0.1, time_zone +08:00, collation utf8mb4_0900_ai_ci."
