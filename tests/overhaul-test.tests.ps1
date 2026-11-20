$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ("lovis-overhaul-test-" + [Guid]::NewGuid().ToString('N'))
$originalLocalAppData = $env:LOCALAPPDATA

Add-Type -TypeDefinition @'
using System;
namespace Lovis {
    public sealed class MsfsPumpFailureWriter : IDisposable {
        public static int Pump;
        public static int Native;
        public static int Owned;
        public static int Reads;
        public static bool Overhaul;
        public static bool AllowOverhaul = true;
        public MsfsPumpFailureWriter(string path, int engine) { }
        public void Set(bool value) {
            Pump = value ? 1 : 0;
            Native = Pump;
            Owned = Pump;
            if (value) Reads = 0;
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
    $scriptText = Get-Content -LiteralPath (Join-Path $root 'tools\Test-MsfsPumpFailure.ps1') -Raw
    $block = @'
if ($Run) {
    throw 'Pump-failure injection is disabled after the authorized test. Obtain explicit approval before enabling another injection.'
}
'@
    if (-not $scriptText.Contains($block)) { throw 'Expected injection guard was not found.' }
    $scriptText = $scriptText.Replace($block, '')
    Set-Content -LiteralPath (Join-Path $tempRoot 'Test-MsfsPumpFailure.ps1') -Value $scriptText
    Copy-Item -LiteralPath (Join-Path $root 'tools\PumpFailureTestGuards.ps1') -Destination $tempRoot
    Set-Content -LiteralPath (Join-Path $tempRoot 'SimConnect.dll') -Value 'mock'
    $telemetry = @'
param([string]$SimConnectDllPath)
if ([Lovis.MsfsPumpFailureWriter]::Pump -eq 1) {
    [Lovis.MsfsPumpFailureWriter]::Reads++
    if ([Lovis.MsfsPumpFailureWriter]::AllowOverhaul -and [Lovis.MsfsPumpFailureWriter]::Reads -ge 3) {
        [Lovis.MsfsPumpFailureWriter]::Pump = 0
        [Lovis.MsfsPumpFailureWriter]::Native = 0
        [Lovis.MsfsPumpFailureWriter]::Owned = 0
        [Lovis.MsfsPumpFailureWriter]::Overhaul = $true
    }
}
$r = [ordered]@{
    absolute_time_seconds = [DateTime]::UtcNow.Ticks / 10000000.0
    on_ground = 1; parking_brake = 1; parking_brake_indicator = 1; indicated_airspeed_knots = 0
    overhaul_engine_command = 0
}
foreach ($engine in 1,2) {
    foreach ($suffix in 'rpm','combustion','failed','custom_failure','fire','pump_failure','failure_owned',
                        'boost_switch','native_boost_on','custom_boost_on','carb_ice_pct','plug_fouling_pct',
                        'fault_bits','generator_failure','generator_regulator_failure','generator_relay_tripped','overheat_count') {
        $r["engine${engine}_$suffix"] = 0
    }
    foreach ($suffix in 'health_pct','prop_health_pct','generator_health_pct') {
        $r["engine${engine}_$suffix"] = if ([Lovis.MsfsPumpFailureWriter]::Overhaul) { 100 } else { 99 }
    }
}
$r.engine1_pump_failure = [Lovis.MsfsPumpFailureWriter]::Pump
$r.engine1_failed = [Lovis.MsfsPumpFailureWriter]::Native
$r.engine1_failure_owned = [Lovis.MsfsPumpFailureWriter]::Owned
@{readOnly = $true; aircraftTitle = 'Mock Classic'; readings = $r} | ConvertTo-Json -Depth 3 -Compress
'@
    Set-Content -LiteralPath (Join-Path $tempRoot 'Read-MsfsTelemetry.ps1') -Value $telemetry
    $script = Join-Path $tempRoot 'Test-MsfsPumpFailure.ps1'
    $dll = Join-Path $tempRoot 'SimConnect.dll'

    $output = @(& $script -Engine 1 -ObserveOverhaul -Run -BoostWaitSeconds 15 -SimConnectDllPath $dll -Confirm:$false)
    if (-not ($output -contains 'Verified overhaul: both engines, propellers and generators reset; checked faults and ownership are clear.') -or
        -not ($output -contains 'Cleanup verified: test pump flag, LoVis failure ownership and native failure are clear.')) {
        throw 'Overhaul success path did not verify both reset and cleanup.'
    }
    'PASS: observed overhaul resets the mock failure before cleanup'

    [Lovis.MsfsPumpFailureWriter]::AllowOverhaul = $false
    [Lovis.MsfsPumpFailureWriter]::Overhaul = $false
    $timedOut = $false
    try { & $script -Engine 1 -ObserveOverhaul -Run -BoostWaitSeconds 15 -SimConnectDllPath $dll -Confirm:$false | Out-Null }
    catch {
        if ($_.Exception.Message -notmatch 'Engine overhaul reset was not verified before timeout') { throw }
        $timedOut = $true
    }
    if (-not $timedOut -or [Lovis.MsfsPumpFailureWriter]::Pump -ne 0 -or
        [Lovis.MsfsPumpFailureWriter]::Native -ne 0 -or [Lovis.MsfsPumpFailureWriter]::Owned -ne 0) {
        throw 'Overhaul timeout was not surfaced with the mock failure cleared.'
    }
    $journals = @(Get-ChildItem -LiteralPath (Join-Path $tempRoot 'LoVis-DC3-Test-Recovery') -Filter 'pump-test-*.json' -File)
    if ($journals.Count -ne 2) { throw 'Expected two mock recovery journals.' }
    foreach ($journal in $journals) {
        if (-not (Test-Path -LiteralPath "$($journal.FullName).resolved")) { throw 'Mock cleanup journal unresolved.' }
    }
    'PASS: overhaul timeout is surfaced after clearing the mock failure'
} finally {
    $env:LOCALAPPDATA = $originalLocalAppData
    if (Test-Path -LiteralPath $tempRoot) {
        $resolved = (Resolve-Path -LiteralPath $tempRoot).ProviderPath
        if ($resolved -ne $tempRoot) { throw 'Unexpected temporary test directory path.' }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
