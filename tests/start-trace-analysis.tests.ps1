$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$scriptPath = Join-Path $PSScriptRoot '..\tools\Measure-MsfsStartTrace.ps1'
$path = Join-Path ([IO.Path]::GetTempPath()) ("lovis-start-test-" + [guid]::NewGuid().ToString('N') + '.jsonl')

function New-Sample($second, $source, $energize, $mesh, $active, $rpm, $volts, $amps) {
    [ordered]@{
        readOnly = $true
        aircraftTitle = 'Douglas DC-3 Eastern N18124 - Pax Classic'
        receivedUtc = [DateTimeOffset]::Parse('2026-11-23T12:00:00Z').AddSeconds($second).ToString('o')
        readings = [ordered]@{
            absolute_time_seconds = 100 + $second
            ship_battery_master = [int]($source -eq 'ship')
            cart_battery_master = [int]($source -eq 'cart')
            external_power_on = 0
            starter_energize_selector = $energize
            starter_mesh_selector = $mesh
            engine1_starter_active = 0; engine2_starter_active = $active
            engine2_boost_switch = 0; engine2_native_boost_on = 0
            engine2_left_magneto = 0; engine2_right_magneto = 0; engine2_combustion = 0
            engine2_pilot_mixture_ratio = 0; engine2_pilot_throttle_ratio = 0.1
            engine1_rpm = 0; engine2_rpm = $rpm
            main_bus_volts = $volts; ship_battery_load_amps = $amps
        }
    }
}
function Write-Samples($samples) {
    $lines = @($samples | ForEach-Object { $_ | ConvertTo-Json -Depth 4 -Compress })
    [IO.File]::WriteAllLines($path, [string[]]$lines)
}
try {
    $samples = @(
        (New-Sample 0 'cart' 1 1 0 0 28.5 0),
        (New-Sample 1 'ship' 1 1 0 0 25.4 35),
        (New-Sample 2 'ship' 2 1 0 0 25.3 40),
        (New-Sample 3 'ship' 2 2 1 100 24.9 300),
        (New-Sample 4 'ship' 2 2 1 200 24.7 350),
        (New-Sample 5 'ship' 1 1 0 900 28 0)
    )
    Write-Samples $samples
    $result = & $scriptPath -Path $path -ExpectedTitle $samples[0].aircraftTitle -Engine 2 | ConvertFrom-Json
    if ($result.totalSamples -ne 6 -or $result.excludedSourceSamples -ne 1 -or
        $result.phases.baseline.count -ne 1 -or $result.phases.energize.count -ne 1 -or
        $result.phases.cranking.count -ne 2 -or $result.phases.cranking.minimumVolts -ne 24.7 -or
        $result.phases.cranking.maximumAmps -ne 350 -or $result.maximumSampleGapSeconds -ne 1 -or
        $result.energizeTransitions.Count -ne 1 -or $result.energizeTransitions[0].beforeAmps -ne 35 -or
        $result.energizeTransitions[0].afterAmps -ne 40 -or $result.energizeTransitions[0].deltaAmps -ne 5 -or
        @($result.controlTransitions | Where-Object { $_.field -eq 'engine2_starter_active' -and $_.value -eq 1 }).Count -ne 1) {
        throw 'Trace analysis returned incorrect source, phase or extrema results.'
    }

    Write-Samples @($samples[0], $samples[1], $samples[2])
    $result = & $scriptPath -Path $path -ExpectedTitle $samples[0].aircraftTitle -Engine 2 | ConvertFrom-Json
    if ($result.phases.cranking.count -ne 0 -or $null -ne $result.phases.cranking.minimumVolts) {
        throw 'A missing crank phase must remain explicitly unavailable.'
    }

    $wrong = New-Sample 1 'ship' 1 1 0 0 25 35
    $wrong.aircraftTitle = 'Different Classic'
    Write-Samples @($samples[0], $wrong)
    $rejected = $false
    try { $null = & $scriptPath -Path $path -ExpectedTitle $samples[0].aircraftTitle -Engine 2 }
    catch { $rejected = $_.Exception.Message -match 'aircraft title' }
    if (-not $rejected) { throw 'Mixed aircraft must be rejected.' }

    $missing = New-Sample 1 'ship' 1 1 0 0 25 35
    $missing.readings.Remove('engine2_starter_active')
    Write-Samples @($missing)
    $rejected = $false
    try { $null = & $scriptPath -Path $path -ExpectedTitle $samples[0].aircraftTitle -Engine 2 }
    catch { $rejected = $_.Exception.Message -match 'engine2_starter_active' }
    if (-not $rejected) { throw 'Missing start telemetry must be rejected.' }

    Write-Samples @($samples[2], $samples[1])
    $rejected = $false
    try { $null = & $scriptPath -Path $path -ExpectedTitle $samples[0].aircraftTitle -Engine 2 }
    catch { $rejected = $_.Exception.Message -match 'time' }
    if (-not $rejected) { throw 'Out-of-order samples must be rejected.' }
    'PASS: start trace analysis classifies sampled phases and rejects incomplete or mixed data.'
} finally {
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
}
