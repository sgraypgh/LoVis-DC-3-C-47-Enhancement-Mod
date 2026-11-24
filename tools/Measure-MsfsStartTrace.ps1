[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)]
    [string]$Path,
    [Parameter(Mandatory=$true)]
    [string]$ExpectedTitle,
    [Parameter(Mandatory=$true)]
    [ValidateSet(1,2)]
    [int]$Engine
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ([string]::IsNullOrWhiteSpace($ExpectedTitle)) { throw 'An exact aircraft title is required.' }

$phases = [ordered]@{}
foreach ($name in 'baseline','energize','cranking') {
    $phases[$name] = [ordered]@{ count = 0; minimumVolts = $null; maximumVolts = $null
        minimumAmps = $null; maximumAmps = $null }
}
$total = 0
$excluded = 0
$unclassified = 0
$previousReceived = $null
$previousSimTime = $null
$previousShipSample = $null
$transitions = [System.Collections.Generic.List[object]]::new()
$controlTransitions = [System.Collections.Generic.List[object]]::new()
$maximumGap = 0.0
$selector = if ($Engine -eq 1) { 0 } else { 2 }
$fields = @('absolute_time_seconds','ship_battery_master','cart_battery_master','external_power_on',
    'starter_energize_selector','starter_mesh_selector','engine1_starter_active','engine2_starter_active',
    'engine1_rpm','engine2_rpm','main_bus_volts','ship_battery_load_amps')
$controls = @('starter_energize_selector','starter_mesh_selector',"engine${Engine}_boost_switch",
    "engine${Engine}_native_boost_on","engine${Engine}_left_magneto","engine${Engine}_right_magneto",
    "engine${Engine}_starter_active","engine${Engine}_combustion")
$fields += $controls | Where-Object { $_ -notin $fields }
$fields += "engine${Engine}_pilot_mixture_ratio", "engine${Engine}_pilot_throttle_ratio"
$booleanFields = @('ship_battery_master','cart_battery_master','external_power_on',
    'engine1_starter_active','engine2_starter_active',"engine${Engine}_boost_switch",
    "engine${Engine}_native_boost_on","engine${Engine}_left_magneto","engine${Engine}_right_magneto",
    "engine${Engine}_combustion")

foreach ($line in @(Get-Content -LiteralPath $Path)) {
    if ([string]::IsNullOrWhiteSpace($line)) { throw 'Empty trace line.' }
    $sample = $line | ConvertFrom-Json -ErrorAction Stop
    $total++
    if ($sample.readOnly -isnot [bool] -or -not $sample.readOnly -or
        $sample.aircraftTitle -cne $ExpectedTitle) {
        throw "Sample $total must be read-only and match the exact aircraft title."
    }
    $received = [DateTimeOffset]::MinValue
    if (-not [DateTimeOffset]::TryParseExact($sample.receivedUtc, 'o',
            [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$received)) {
        throw "Sample $total has an invalid receive time."
    }
    if ($null -ne $previousReceived) {
        $gap = ($received - $previousReceived).TotalSeconds
        if ($gap -le 0) { throw "Sample $total has non-increasing receive time." }
        $maximumGap = [Math]::Max($maximumGap, $gap)
    }
    $previousReceived = $received
    $r = $sample.readings
    foreach ($field in $fields) {
        $property = $r.PSObject.Properties[$field]
        if (-not $property -or $null -eq $property.Value -or
            $property.Value -isnot [ValueType] -or $property.Value -is [bool]) {
            throw "Sample $total has missing or nonnumeric telemetry: $field."
        }
        $value = [double]$property.Value
        if ([double]::IsNaN($value) -or [double]::IsInfinity($value)) {
            throw "Sample $total has nonfinite telemetry: $field."
        }
        if ($field -in $booleanFields -and $value -notin 0,1) {
            throw "Sample $total has invalid boolean telemetry: $field."
        }
    }
    if ($r.starter_energize_selector -notin 0,1,2 -or $r.starter_mesh_selector -notin 0,1,2) {
        throw "Sample $total has an invalid starter selector."
    }
    if ($null -ne $previousSimTime -and $r.absolute_time_seconds -lt $previousSimTime) {
        throw "Sample $total has decreasing simulator time."
    }
    $previousSimTime = $r.absolute_time_seconds
    if ($r.ship_battery_master -ne 1 -or $r.cart_battery_master -ne 0 -or $r.external_power_on -ne 0) {
        $excluded++
        $previousShipSample = $null
        continue
    }
    if ($null -ne $previousShipSample) {
        $before = $previousShipSample.readings
        foreach ($field in $controls) {
            if ($before.$field -ne $r.$field) {
                $controlTransitions.Add([ordered]@{
                    receivedUtc = $sample.receivedUtc; field = $field
                    previousValue = $before.$field; value = $r.$field
                    rpm = $r."engine${Engine}_rpm"; mixture = $r."engine${Engine}_pilot_mixture_ratio"
                    throttle = $r."engine${Engine}_pilot_throttle_ratio"; batteryAmps = $r.ship_battery_load_amps
                })
            }
        }
        if ($before.starter_energize_selector -eq 1 -and $r.starter_energize_selector -eq $selector -and
            $before.starter_mesh_selector -eq 1 -and $r.starter_mesh_selector -eq 1 -and
            $before.engine1_starter_active -eq 0 -and $before.engine2_starter_active -eq 0 -and
            $r.engine1_starter_active -eq 0 -and $r.engine2_starter_active -eq 0 -and
            $before.engine1_rpm -eq 0 -and $before.engine2_rpm -eq 0 -and
            $r.engine1_rpm -eq 0 -and $r.engine2_rpm -eq 0) {
            $transitions.Add([ordered]@{
                beforeUtc = $previousShipSample.receivedUtc; afterUtc = $sample.receivedUtc
                gapSeconds = ($received - $previousShipSample.received).TotalSeconds
                beforeAmps = [double]$before.ship_battery_load_amps
                afterAmps = [double]$r.ship_battery_load_amps
                deltaAmps = [double]$r.ship_battery_load_amps - [double]$before.ship_battery_load_amps
            })
        }
    }
    $previousShipSample = [pscustomobject]@{ readings = $r; receivedUtc = $sample.receivedUtc; received = $received }
    $phase = $null
    if ($r."engine${Engine}_starter_active" -eq 1) {
        $phase = 'cranking'
    } elseif ($r.engine1_starter_active -eq 0 -and $r.engine2_starter_active -eq 0 -and
        $r.engine1_rpm -eq 0 -and $r.engine2_rpm -eq 0) {
        if ($r.starter_energize_selector -eq 1 -and $r.starter_mesh_selector -eq 1) {
            $phase = 'baseline'
        } elseif ($r.starter_energize_selector -eq $selector -and $r.starter_mesh_selector -eq 1) {
            $phase = 'energize'
        }
    }
    if ($null -eq $phase) { $unclassified++; continue }
    $summary = $phases[$phase]
    $summary.count++
    foreach ($metric in @(@('Volts',[double]$r.main_bus_volts), @('Amps',[double]$r.ship_battery_load_amps))) {
        $min = 'minimum' + $metric[0]
        $max = 'maximum' + $metric[0]
        if ($null -eq $summary[$min] -or $metric[1] -lt $summary[$min]) { $summary[$min] = $metric[1] }
        if ($null -eq $summary[$max] -or $metric[1] -gt $summary[$max]) { $summary[$max] = $metric[1] }
    }
}
if ($total -eq 0) { throw 'Trace contains no samples.' }
[ordered]@{
    warning = 'Read-only sampled values, not calibrated current or proof of transient extremes; phases may contain multiple intervals and adjacent changes are not necessarily caused by the selector.'
    aircraftTitle = $ExpectedTitle
    engine = $Engine
    totalSamples = $total
    excludedSourceSamples = $excluded
    unclassifiedSamples = $unclassified
    maximumSampleGapSeconds = $maximumGap
    energizeTransitions = @($transitions.ToArray())
    controlTransitions = @($controlTransitions.ToArray())
    phases = $phases
} | ConvertTo-Json -Depth 5 -Compress
