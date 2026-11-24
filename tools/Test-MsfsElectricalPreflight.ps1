[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)]
    [string]$ExpectedTitle,

    [ValidateSet('Stopped','Ship','Powered')]
    [string]$Mode = 'Stopped',

    [ValidateSet(0,1,2)]
    [int]$CheckStartMainFuelEngine = 0,

    [string]$SimConnectDllPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'ElectricalPreflightGuards.ps1')

$arguments = @{ ElectricalDetail = $true; Samples = 2; IntervalSeconds = 1 }
if ($SimConnectDllPath) { $arguments.SimConnectDllPath = $SimConnectDllPath }
$snapshots = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') @arguments |
    ForEach-Object { $_ | ConvertFrom-Json -ErrorAction Stop })
if ($snapshots.Count -ne 2) { throw 'Expected exactly two telemetry snapshots.' }
Assert-ElectricalPreflight $snapshots[0] $snapshots[1] $ExpectedTitle $Mode
if ($CheckStartMainFuelEngine -ne 0) {
    if ($Mode -ne 'Stopped') { throw 'Start fuel routing check requires stopped preflight mode.' }
    Assert-StartMainFuelRouting $snapshots[0] $snapshots[1] $CheckStartMainFuelEngine
}

[ordered]@{
    status = 'preflight_passed'
    warning = 'Read-only sampled preflight; not authorization to execute a test or proof of transient behavior.'
    aircraftTitle = $snapshots[1].aircraftTitle
    mode = $Mode
    checkedStartMainFuelEngine = $CheckStartMainFuelEngine
    receivedUtc = $snapshots[1].receivedUtc
    batteryChargePct = $snapshots[1].readings.battery_charge_pct
    batteryLoadAmps = $snapshots[1].readings.ship_battery_load_amps
    samples = $snapshots
} | ConvertTo-Json -Depth 6 -Compress
