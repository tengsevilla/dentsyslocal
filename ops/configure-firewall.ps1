# configure-firewall.ps1 — allow clinic devices to reach the app
#
# MUST RUN ELEVATED.
#
# Opens inbound 3000 (Next.js) and 3001 (Express API) to the LOCAL SUBNET ONLY,
# on the Private and Domain profiles. Never `-RemoteAddress Any`, and never Public —
# the clinic wifi must be marked Private for these to apply.
#
# MySQL's 3307 is deliberately NOT opened. The database binds 127.0.0.1 and is
# reached only by the API on the same machine; exposing it to the LAN would undo
# the bind-address decision in db/dentsyslocal.cnf.
#
# Idempotent: removes rules of the same name before recreating them.

$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal] `
    [Security.Principal.WindowsIdentity]::GetCurrent()
).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    throw "Not elevated. Re-run from an Administrator PowerShell window."
}

$rules = @(
    @{ Name = 'dentsyslocal - Web (3000)'; Port = 3000 },
    @{ Name = 'dentsyslocal - API  (3001)'; Port = 3001 }
)

foreach ($r in $rules) {
    Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue |
        Remove-NetFirewallRule -ErrorAction SilentlyContinue

    New-NetFirewallRule `
        -DisplayName  $r.Name `
        -Direction    Inbound `
        -Action       Allow `
        -Protocol     TCP `
        -LocalPort    $r.Port `
        -RemoteAddress LocalSubnet `
        -Profile      Domain,Private `
        -Description  'dentsyslocal — clinic LAN only. See ops/configure-firewall.ps1' | Out-Null

    Write-Host "Created: $($r.Name)  (TCP $($r.Port), LocalSubnet, Domain+Private)"
}

Write-Host "`n--- verifying ---"
Get-NetFirewallRule -DisplayName 'dentsyslocal*' |
    Select-Object DisplayName, Enabled, Direction, Action, Profile |
    Format-Table -AutoSize

Write-Host "--- network profile (must be Private, not Public, for these to apply) ---"
Get-NetConnectionProfile | Select-Object Name, InterfaceAlias, NetworkCategory | Format-Table -AutoSize

Write-Host @"

If NetworkCategory shows 'Public' for the clinic wifi, these rules will NOT apply. Fix with:
  Set-NetConnectionProfile -InterfaceAlias '<alias>' -NetworkCategory Private

Then confirm from a SECOND device on the wifi — browsing to http://<clinic-pc-ip>:3000.
That is the only check that actually proves this worked; testing from this machine
never touches the firewall.
"@
