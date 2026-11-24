[CmdletBinding(SupportsShouldProcess=$true)]
param(
    [Parameter(Mandatory=$true)]
    [string]$ExpectedTitle,
    [Parameter(Mandatory=$true)]
    [string]$SimConnectDllPath,
    [Parameter(Mandatory=$true)]
    [ValidateSet(1,2)]
    [int]$Engine,
    [string]$TracePath,
    [switch]$Run
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'ElectricalPreflightGuards.ps1')
. (Join-Path $PSScriptRoot 'StarterEnergizeAutomation.ps1')
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath

function Read-TelemetryPair {
    $samples = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -ElectricalDetail -Samples 2 `
        -IntervalSeconds 1 -SimConnectDllPath $SimConnectDllPath |
        ForEach-Object { $_ | ConvertFrom-Json -ErrorAction Stop })
    if ($samples.Count -ne 2) { throw 'Expected two telemetry snapshots.' }
    return $samples
}
function Assert-Pair($Samples, [string]$Mode, [int]$Selector) {
    Assert-ElectricalPreflight $Samples[0] $Samples[1] $ExpectedTitle $Mode `
        -ExpectedEnergizeSelector $Selector
    $ship = if ($Mode -eq 'Ship') { 1 } else { 0 }
    Assert-EnergizerPair $Samples $ship $Selector
}

$initial = @(Read-TelemetryPair)
Assert-Pair $initial 'Stopped' 1
if (-not $Run -or -not $PSCmdlet.ShouldProcess($ExpectedTitle,
        "Power SHIP, energize starter $Engine without meshing, then return both off")) {
    Write-Output 'PRECHECK ONLY: no cockpit event sent.'
    return
}
if ([string]::IsNullOrWhiteSpace($TracePath)) { throw 'A new trace path is required for a live energizer test.' }
if (-not ('Lovis.MsfsLandingLightEvents' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsLandingLightEvents.cs')
}
if (-not ('Lovis.MsfsStarterEnergizeWriter' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsStarterEnergizeWriter.cs')
}
$trace = [IO.File]::Open($TracePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
$shipWriter = $null
$starterWriter = $null
$script:currentStage = 'trace_initialization'
function Write-TestTrace($Stage, $Data) {
    $line = @{ utc = [DateTime]::UtcNow.ToString('o'); stage = $Stage; data = $Data } |
        ConvertTo-Json -Depth 8 -Compress
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes($line + "`n")
    $trace.Write($bytes, 0, $bytes.Length)
    $trace.Flush($true)
}
function Read-TracedPair([string]$Mode, [int]$Selector) {
    $samples = @(Read-TelemetryPair)
    Write-TestTrace "read_$Mode" $samples
    Assert-Pair $samples $Mode $Selector
    return $samples
}
try {
    Write-TestTrace 'initial_stopped' $initial
    $script:currentStage = 'event_transport_initialization'
    $shipWriter = New-Object Lovis.MsfsLandingLightEvents -ArgumentList $SimConnectDllPath
    $starterWriter = New-Object Lovis.MsfsStarterEnergizeWriter -ArgumentList $SimConnectDllPath
    $result = Invoke-StarterEnergizeAutomation $Engine { Read-TracedPair 'Stopped' 1 } `
        { param($selector) Read-TracedPair 'Ship' $selector } `
        { param($on) Write-TestTrace 'ship_event_attempt' $on; $shipWriter.SetShip($on) } `
        { param($selector) Write-TestTrace 'energizer_event_attempt' $selector; $starterWriter.SetSelector($selector) } `
        { $shipWriter.CheckMessages(); $starterWriter.CheckMessages() } `
        { Start-Sleep -Milliseconds 1500 } `
        { param($stage) $script:currentStage = $stage; Write-TestTrace 'stage' $stage }
    $script:currentStage = 'result_reporting'
    $baseline = [double]$result.baseline[1].readings.ship_battery_load_amps
    $energized = [double]$result.energized[1].readings.ship_battery_load_amps
    Write-TestTrace 'completed' @{ baselineAmps = $baseline; energizedAmps = $energized }
    [ordered]@{
        status = 'sequence_completed'
        warning = 'Energizer-only switch and native current test; it does not mesh or start an engine.'
        aircraftTitle = $ExpectedTitle; engine = $Engine
        baselineAmps = $baseline; energizedAmps = $energized; deltaAmps = $energized - $baseline
        finalBatteryChargePct = $result.final[1].readings.battery_charge_pct
        snapshots = $result
    } | ConvertTo-Json -Depth 8 -Compress
} catch {
    $reason = $_.Exception.Message
    try { Write-TestTrace 'stopped' @{ step = $script:currentStage; reason = $reason } }
    catch {
        throw "Energizer test stopped at $($script:currentStage): $reason Trace write also failed: $($_.Exception.Message) SHIP or the energizer may be on. Inspect the cockpit; no automatic retry or reset was attempted."
    }
    throw "Energizer test stopped at $($script:currentStage): $reason SHIP or the energizer may be on. Inspect the cockpit; no automatic retry or reset was attempted."
} finally {
    if ($starterWriter) { $starterWriter.Dispose() }
    if ($shipWriter) { $shipWriter.Dispose() }
    $trace.Dispose()
}
