[CmdletBinding()]
param([string]$SimConnectDllPath)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'PumpFailureTestGuards.ps1')
. (Join-Path $PSScriptRoot 'UnownedNativeFailureJournal.ps1')

$mutex = New-Object Threading.Mutex -ArgumentList $false,'Local\LoVisDC3PumpFailureTest'
$acquired = $false
try {
    try { $acquired = $mutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] {
        $acquired = $true
        throw 'A prior test was interrupted. Inspect its recovery journal before continuing.'
    }
    if (-not $acquired) { throw 'Another LoVis failure test or recovery is running.' }
    Assert-UnownedNativeNoPendingJournals (Join-Path $env:LOCALAPPDATA 'LoVis-DC3-Test-Recovery')
    $before = @(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue)
    if ($before.Count -ne 1) { throw 'Expected exactly one running MSFS instance.' }
    $beforeIdentity = [pscustomobject]@{ Id = $before[0].Id; StartTime = $before[0].StartTime }

    $parameters = @{ Samples = 2; IntervalSeconds = 1 }
    if ($SimConnectDllPath) { $parameters.SimConnectDllPath = $SimConnectDllPath }
    $json = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') @parameters)
    if ($json.Count -ne 2) { throw 'Expected two complete telemetry snapshots.' }
    $earlier = $json[0] | ConvertFrom-Json -ErrorAction Stop
    $current = $json[1] | ConvertFrom-Json -ErrorAction Stop
    $after = @(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue)
    if ($after.Count -ne 1) { throw 'The simulator process changed during the preflight.' }
    $afterIdentity = [pscustomobject]@{ Id = $after[0].Id; StartTime = $after[0].StartTime }
    Assert-UnownedNativeSameSimulator $beforeIdentity $afterIdentity
    Assert-UnownedNativeFreshSnapshotPair $earlier $current
    Assert-UnownedNativeFailureBaseline $earlier $earlier.aircraftTitle
    Assert-UnownedNativeFailureBaseline $current $earlier.aircraftTitle
    Write-Output 'PRECHECK ONLY: recent advancing Classic snapshots show a clear, stopped ramp baseline.'
    Write-Output 'No failure was injected or cleared. Shared native-failure ownership cannot be proven.'
} finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
