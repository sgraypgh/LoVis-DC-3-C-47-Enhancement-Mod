[CmdletBinding(SupportsShouldProcess=$true)]
param(
    [Parameter(Mandatory=$true)][string]$ExpectedTitle,
    [Parameter(Mandatory=$true)][string]$SimConnectDllPath,
    [Parameter(Mandatory=$true)][ValidateSet(1,2)][int]$Engine,
    [string]$TracePath,
    [switch]$Run
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'ElectricalPreflightGuards.ps1')
. (Join-Path $PSScriptRoot 'StarterEnergizeAutomation.ps1')
. (Join-Path $PSScriptRoot 'BoostPumpAutomation.ps1')
. (Join-Path $PSScriptRoot 'MainFuelSelectorTest.ps1')
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath
function Read-StoppedPair {
    $samples = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -ElectricalDetail -Samples 2 `
        -IntervalSeconds 1 -SimConnectDllPath $SimConnectDllPath |
        ForEach-Object { $_ | ConvertFrom-Json -ErrorAction Stop })
    if ($samples.Count -ne 2) { throw 'Expected two telemetry snapshots.' }
    Assert-ElectricalPreflight $samples[0] $samples[1] $ExpectedTitle 'Stopped'
    Assert-BoostPumpPair $samples 0 $Engine 0
    return $samples
}
$initial = @(Read-StoppedPair)
Assert-MainFuelSelectorBefore $initial $Engine
$tank = if ($Engine -eq 1) { 'LEFT MAIN' } else { 'RIGHT MAIN' }
if (-not $Run -or -not $PSCmdlet.ShouldProcess($ExpectedTitle, "Set engine $Engine native fuel selector to $tank once")) {
    Write-Output 'PRECHECK ONLY: no cockpit event sent.'
    return
}
if ([string]::IsNullOrWhiteSpace($TracePath)) { throw 'A new trace path is required.' }
if (-not ('Lovis.MsfsMainFuelSelectorEvent' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsMainFuelSelectorEvent.cs')
}
$trace = [IO.File]::Open($TracePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
$writer = $null
function Write-Trace($Stage, $Data) {
    $line = @{ utc = [DateTime]::UtcNow.ToString('o'); stage = $Stage; data = $Data } |
        ConvertTo-Json -Depth 8 -Compress
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes($line + "`n")
    $trace.Write($bytes, 0, $bytes.Length)
    $trace.Flush($true)
}
try {
    Write-Trace 'precheck' $initial
    $writer = New-Object Lovis.MsfsMainFuelSelectorEvent -ArgumentList $SimConnectDllPath,$Engine
    $result = Invoke-MainFuelSelectorTest $Engine { Read-StoppedPair } { $writer.SetMain() } `
        { $writer.CheckMessages() } { Start-Sleep -Milliseconds 1500 } ${function:Write-Trace}
    Write-Trace 'completed' $result.final
    [ordered]@{
        status = 'selector_test_completed'
        warning = 'Readback does not establish fuel delivery or authorize an engine start.'
        aircraftTitle = $ExpectedTitle
        engine = $Engine
        samples = $result
    } | ConvertTo-Json -Depth 8 -Compress
} catch {
    $reason = $_.Exception.Message
    try { Write-Trace 'stopped' $reason }
    catch { throw "Fuel selector test stopped: $reason Trace also failed: $($_.Exception.Message) Outcome may be unknown; do not retry." }
    throw "Fuel selector test stopped: $reason Outcome may be unknown; do not retry."
} finally {
    if ($writer) { $writer.Dispose() }
    $trace.Dispose()
}
