$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ("lovis-combined-test-" + [Guid]::NewGuid().ToString('N'))
$originalLocalAppData = $env:LOCALAPPDATA

Add-Type -TypeDefinition @'
using System;
namespace Lovis {
    public sealed class MsfsPumpFailureWriter : IDisposable {
        public static int Pump;
        public static int Engine;
        public static bool FailEngineWrite;
        public MsfsPumpFailureWriter(string path, int engine) { }
        public void Set(bool value) { Pump = value ? 1 : 0; }
        public void SetEngineFailure(bool value) {
            Engine = value ? 1 : 0;
            if (value && FailEngineWrite) throw new InvalidOperationException("Simulated write failure");
        }
        public void CheckMessages() { }
        public void Dispose() { }
    }
}
'@

function Get-Process {
    param($Name, $ErrorAction)
    [pscustomobject]@{ Id = 987654; StartTime = [DateTime]'2026-01-01T00:00:00Z' }
}

try {
    New-Item -ItemType Directory -Path $tempRoot | Out-Null
    $env:LOCALAPPDATA = $tempRoot
    $scriptText = Get-Content -LiteralPath (Join-Path $root 'tools\Test-MsfsCombinedFailure.ps1') -Raw
    $block = @'
if ($Run) {
    throw 'Combined-failure injection is disabled. Obtain explicit approval before enabling a test.'
}
'@
    if (-not $scriptText.Contains($block)) { throw 'Expected injection guard was not found.' }
    $scriptText = $scriptText.Replace($block, '')
    Set-Content -LiteralPath (Join-Path $tempRoot 'Test-MsfsCombinedFailure.ps1') -Value $scriptText
    Copy-Item -LiteralPath (Join-Path $root 'tools\PumpFailureTestGuards.ps1') -Destination $tempRoot
    Set-Content -LiteralPath (Join-Path $tempRoot 'SimConnect.dll') -Value 'mock'
    $telemetry = @'
param([string]$SimConnectDllPath)
$engine = [Lovis.MsfsPumpFailureWriter]::Engine
[ordered]@{
    readOnly = $true
    aircraftTitle = 'Mock Classic'
    readings = [ordered]@{
        absolute_time_seconds = [DateTime]::UtcNow.Ticks / 10000000.0
        on_ground = 1; parking_brake = 1; indicated_airspeed_knots = 0
        engine1_rpm = 0; engine2_rpm = 0; engine1_combustion = 0; engine2_combustion = 0
        main_bus_volts = 24; engine1_boost_switch = 1
        engine1_native_boost_on = 1; engine1_custom_boost_on = 0; engine1_fire = 0
        engine1_pump_failure = [Lovis.MsfsPumpFailureWriter]::Pump
        engine1_custom_failure = $engine; engine1_failed = $engine; engine1_failure_owned = $engine
    }
} | ConvertTo-Json -Depth 3 -Compress
'@
    Set-Content -LiteralPath (Join-Path $tempRoot 'Read-MsfsTelemetry.ps1') -Value $telemetry
    $script = Join-Path $tempRoot 'Test-MsfsCombinedFailure.ps1'
    $dll = Join-Path $tempRoot 'SimConnect.dll'

    $output = @(& $script -Engine 1 -Run -SimConnectDllPath $dll -Confirm:$false)
    if (-not ($output -contains 'Pump failure is bypassed by powered boost.') -or
        -not ($output -contains 'Separate engine failure remains active despite powered boost.') -or
        -not ($output -contains 'Clearing the engine failure restored powered pump bypass.') -or
        -not ($output -contains 'Cleanup verified: both test flags, native failure and ownership are clear.')) {
        throw 'Combined failure success path did not complete all phases.'
    }
    if ([Lovis.MsfsPumpFailureWriter]::Pump -ne 0 -or [Lovis.MsfsPumpFailureWriter]::Engine -ne 0) {
        throw 'Success path left a mock test failure active.'
    }
    'PASS: combined test observes all phases and clears both mock failures'

    [Lovis.MsfsPumpFailureWriter]::FailEngineWrite = $true
    $failed = $false
    try { & $script -Engine 1 -Run -SimConnectDllPath $dll -Confirm:$false | Out-Null }
    catch {
        if ($_.Exception.Message -notmatch 'Simulated write failure') { throw }
        $failed = $true
    }
    if (-not $failed -or [Lovis.MsfsPumpFailureWriter]::Pump -ne 0 -or
        [Lovis.MsfsPumpFailureWriter]::Engine -ne 0) {
        throw 'Failed engine write did not propagate its error and restore both mock failures.'
    }
    $journals = @(Get-ChildItem -LiteralPath (Join-Path $tempRoot 'LoVis-DC3-Test-Recovery') -Filter 'pump-test-*.json' -File)
    if ($journals.Count -ne 2) { throw 'Expected two mock recovery journals.' }
    foreach ($journal in $journals) {
        if (-not (Test-Path -LiteralPath "$($journal.FullName).resolved")) { throw 'Mock cleanup journal unresolved.' }
    }
    'PASS: injected write error is surfaced after both mock failures are cleared'

    [Lovis.MsfsPumpFailureWriter]::FailEngineWrite = $false
    [Lovis.MsfsPumpFailureWriter]::Pump = 1
    [Lovis.MsfsPumpFailureWriter]::Engine = 1
    $recovery = Join-Path (Join-Path $tempRoot 'LoVis-DC3-Test-Recovery') 'pump-test-recovery.json'
    [pscustomobject]@{
        version = 2; aircraftTitle = 'Mock Classic'; simProcessId = 987654
        simStartUtc = ([DateTime]'2026-01-01T00:00:00Z').ToUniversalTime().ToString('o')
        engine = 1; originalPumpFailure = 0; originalEngineFailure = 0
    } | ConvertTo-Json | Set-Content -LiteralPath $recovery
    $output = @(& $script -RecoverFrom $recovery -SimConnectDllPath $dll -Confirm:$false)
    if (-not ($output -contains 'Cleanup verified: both test flags, native failure and ownership are clear.') -or
        [Lovis.MsfsPumpFailureWriter]::Pump -ne 0 -or [Lovis.MsfsPumpFailureWriter]::Engine -ne 0 -or
        -not (Test-Path -LiteralPath "$recovery.resolved")) {
        throw 'Matching mock recovery did not restore both test failures.'
    }
    'PASS: matching unresolved combined journal restores both mock failures'
} finally {
    $env:LOCALAPPDATA = $originalLocalAppData
    if (Test-Path -LiteralPath $tempRoot) {
        $resolved = (Resolve-Path -LiteralPath $tempRoot).ProviderPath
        if ($resolved -ne $tempRoot) { throw 'Unexpected temporary test directory path.' }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
