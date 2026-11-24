[CmdletBinding(SupportsShouldProcess=$true)]
param(
    [Parameter(Mandatory=$true)]
    [string]$ExpectedTitle,
    [Parameter(Mandatory=$true)]
    [string]$SimConnectDllPath,
    [string]$TracePath,
    [switch]$Run
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'ElectricalPreflightGuards.ps1')
. (Join-Path $PSScriptRoot 'LandingLightAutomation.ps1')
. (Join-Path $PSScriptRoot 'ShipLightAutomation.ps1')
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath

function Read-TelemetryPair {
    $samples = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -ElectricalDetail -Samples 2 `
        -IntervalSeconds 1 -SimConnectDllPath $SimConnectDllPath |
        ForEach-Object { $_ | ConvertFrom-Json -ErrorAction Stop })
    if ($samples.Count -ne 2) { throw 'Expected two telemetry snapshots.' }
    return $samples
}

function Read-GuardedPair([string]$Mode) {
    $samples = @(Read-TelemetryPair)
    Assert-ElectricalPreflight $samples[0] $samples[1] $ExpectedTitle $Mode
    return $samples
}

$initial = @(Read-GuardedPair 'Stopped')
foreach ($snapshot in $initial) {
    if ($snapshot.readings.landing_light1_switch -ne 0 -or $snapshot.readings.landing_light2_switch -ne 0) {
        throw 'Both landing-light switches must initially be off.'
    }
}
if (-not $Run -or -not $PSCmdlet.ShouldProcess($ExpectedTitle, 'Power SHIP, cycle landing lights and turn SHIP off')) {
    Write-Output 'PRECHECK ONLY: no cockpit event sent.'
    return
}
if ([string]::IsNullOrWhiteSpace($TracePath)) {
    throw 'A new trace path is required for a live SHIP test.'
}
if (-not ('Lovis.MsfsLandingLightEvents' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsLandingLightEvents.cs')
}
$trace = [IO.File]::Open($TracePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
$writer = $null
$script:currentStage = 'trace_initialization'
function Write-TestTrace($Stage, $Data) {
    $line = @{ utc = [DateTime]::UtcNow.ToString('o'); stage = $Stage; data = $Data } |
        ConvertTo-Json -Depth 8 -Compress
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes($line + "`n")
    $trace.Write($bytes, 0, $bytes.Length)
    $trace.Flush($true)
}
function Read-TracedPair([string]$Mode) {
    $samples = @(Read-TelemetryPair)
    Write-TestTrace "read_$Mode" $samples
    Assert-ElectricalPreflight $samples[0] $samples[1] $ExpectedTitle $Mode
    return $samples
}
try {
    Write-TestTrace 'initial_stopped' $initial
    $script:currentStage = 'event_transport_initialization'
    $writer = New-Object Lovis.MsfsLandingLightEvents -ArgumentList $SimConnectDllPath
    $writer.CheckMessages()
    $result = Invoke-ShipLightAutomation { Read-TracedPair 'Stopped' } { Read-TracedPair 'Ship' } `
        { param($on) Write-TestTrace 'ship_event_attempt' $on; $writer.SetShip($on) } `
        { param($on) Write-TestTrace 'light_event_attempt' $on; $writer.Set($on) } `
        { $writer.CheckMessages() } { Start-Sleep -Milliseconds 1500 } `
        { param($stage) $script:currentStage = $stage; Write-TestTrace 'stage' $stage }
    $script:currentStage = 'result_reporting'
    $baseline = [double]$result.baseline[1].readings.ship_battery_load_amps
    $on = [double]$result.lightsOn[1].readings.ship_battery_load_amps
    Write-TestTrace 'completed' @{ baselineAmps = $baseline; lightsOnAmps = $on }
    [ordered]@{
        status = 'sequence_completed'
        warning = 'Sampled native current; not calibrated physical current or a lamp brightness test.'
        aircraftTitle = $ExpectedTitle
        baselineAmps = $baseline
        lightsOnAmps = $on
        deltaAmps = $on - $baseline
        finalBatteryChargePct = $result.final[1].readings.battery_charge_pct
        snapshots = $result
    } | ConvertTo-Json -Depth 8 -Compress
} catch {
    $reason = $_.Exception.Message
    try {
        Write-TestTrace 'stopped' @{ step = $script:currentStage; reason = $reason }
    } catch {
        throw "SHIP light test stopped at $($script:currentStage): $reason Trace write also failed: $($_.Exception.Message) SHIP or lights may be on. Inspect the cockpit; no automatic retry or reset was attempted."
    }
    throw "SHIP light test stopped at $($script:currentStage): $reason SHIP or lights may be on. Inspect the cockpit; no automatic retry or reset was attempted."
} finally {
    if ($writer) { $writer.Dispose() }
    $trace.Dispose()
}
