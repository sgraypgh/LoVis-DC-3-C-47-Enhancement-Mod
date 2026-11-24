[CmdletBinding(SupportsShouldProcess=$true)]
param(
    [Parameter(Mandatory=$true)]
    [string]$ExpectedTitle,

    [Parameter(Mandatory=$true)]
    [string]$SimConnectDllPath,

    [switch]$Run
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'ElectricalPreflightGuards.ps1')
. (Join-Path $PSScriptRoot 'LandingLightAutomation.ps1')
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath

function Read-LightPair {
    $samples = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -ElectricalDetail -Samples 2 `
        -IntervalSeconds 1 -SimConnectDllPath $SimConnectDllPath |
        ForEach-Object { $_ | ConvertFrom-Json -ErrorAction Stop })
    if ($samples.Count -ne 2) { throw 'Expected two telemetry snapshots.' }
    Assert-ElectricalPreflight $samples[0] $samples[1] $ExpectedTitle 'Stopped'
    return $samples
}

$initial = @(Read-LightPair)
if ($initial[0].readings.landing_light1_switch -ne 0 -or $initial[0].readings.landing_light2_switch -ne 0 -or
    $initial[1].readings.landing_light1_switch -ne 0 -or $initial[1].readings.landing_light2_switch -ne 0) {
    throw 'Both landing-light switches must initially be off in both samples.'
}
if (-not $Run -or -not $PSCmdlet.ShouldProcess($ExpectedTitle, 'Switch landing lights on, then off')) {
    Write-Output 'PRECHECK ONLY: no cockpit event sent.'
    return
}
if (-not ('Lovis.MsfsLandingLightEvents' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsLandingLightEvents.cs')
}
$writer = New-Object Lovis.MsfsLandingLightEvents -ArgumentList $SimConnectDllPath
try {
    $writer.CheckMessages()
    $null = Invoke-LandingLightAutomation { Read-LightPair } { param($on) $writer.Set($on) } { $writer.CheckMessages() }
    Write-Output 'PASS: both landing-light switches observed OFF/ON/OFF with sources off; no fault or maintenance command sent.'
} catch {
    throw "Light test stopped: $($_.Exception.Message) Inspect the cockpit before taking further action; no automatic retry or reset was attempted."
} finally {
    $writer.Dispose()
}
