$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
namespace Lovis {
    public sealed class MsfsTelemetry : IDisposable {
        public static string[] Names;
        public static string[] Units;
        public MsfsTelemetry(string path, string[] names, string[] units) {
            Names = names;
            Units = units;
        }
        public double[] ReadSnapshot(ref string title) {
            title = "mock";
            var result = new double[Names.Length];
            for (int i = 0; i < result.Length; i++) result[i] = i + 1;
            return result;
        }
        public void Dispose() { }
    }
}
'@

$script = Join-Path $PSScriptRoot '..\tools\Read-MsfsTelemetry.ps1'
$snapshot = & $script -SimConnectDllPath $script | ConvertFrom-Json
if (-not $snapshot.readOnly) { throw 'Snapshot must be marked read-only.' }
$electrical = @(
    @('main_bus_volts', 'ELECTRICAL BUS VOLTAGE:1', 'volts'),
    @('ship_battery_master', 'ELECTRICAL MASTER BATTERY:1', 'bool'),
    @('cart_battery_master', 'ELECTRICAL MASTER BATTERY:2', 'bool'),
    @('external_power_on', 'EXTERNAL POWER ON:1', 'bool'),
    @('avionics_power_available', 'CIRCUIT ON:28', 'bool'),
    @('nav_lights_on', 'LIGHT NAV ON', 'bool'),
    @('beacon_lights_on', 'LIGHT BEACON ON', 'bool'),
    @('landing_lights_on', 'LIGHT LANDING ON', 'bool'),
    @('pitot_heat_on', 'PITOT HEAT', 'bool'),
    @('pitot_heat_power_available', 'CIRCUIT ON:11', 'bool'),
    @('ship_battery_load_amps', 'ELECTRICAL BATTERY LOAD:1', 'amperes'),
    @('radio_height_feet', 'RADIO HEIGHT', 'feet'),
    @('decision_height_feet', 'DECISION HEIGHT', 'feet')
)
foreach ($field in $electrical) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $snapshot.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect electrical telemetry mapping: $($field[0])"
    }
}
foreach ($engine in 1,2) {
    $line = if ($engine -eq 1) { 4 } else { 6 }
    $expected = @(
        @('prop_lever_pct', "GENERAL ENG PROPELLER LEVER POSITION:$engine", 'percent'),
        @('prop_beta_radians', "PROP BETA:$engine", 'radians'),
        @('prop_feather_switch', "PROP FEATHER SWITCH:$engine", 'bool'),
        @('prop_feathered', "PROP FEATHERED:$engine", 'bool'),
        @('custom_feather_button', "L:DC3_propfeather$engine", 'bool'),
        @('generator_master', "GENERAL ENG MASTER ALTERNATOR:$engine", 'bool'),
        @('generator_switch', "ELECTRICAL GENERATOR SWITCH:$engine", 'bool'),
        @('generator_active', "ELECTRICAL GENERATOR ACTIVE:$engine", 'bool'),
        @('generator_connected', "LINE CONNECTION ON:$line", 'bool'),
        @('generator_bus_amps', "ELECTRICAL GENERATOR AMPS:$engine", 'amperes'),
        @('generator_bus_volts', "ELECTRICAL GENERATOR VOLTAGE:$engine", 'volts'),
        @('generator_online', "L:Lovis_Gen${engine}_Online", 'bool'),
        @('generator_failure_applied', "L:Lovis_Fail_Gen${engine}_Applied", 'bool'),
        @('generator_isolation_state', "L:1:Lovis_Gen${engine}_Isolation_State", 'number'),
        @('generator_isolation_enabled', "L:1:Lovis_Gen${engine}_Isolation_Enabled", 'number')
    )
    foreach ($field in $expected) {
        $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
        if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2]) {
            throw "Missing or incorrect telemetry definition: $($field[1])"
        }
        $name = "engine${engine}_$($field[0])"
        if ($snapshot.readings.$name -ne ($index + 1)) {
            throw "Incorrect telemetry output mapping: $name"
        }
    }
}
$detailSnapshots = @(& $script -SimConnectDllPath $script -ElectricalDetail -Samples 2 -IntervalMilliseconds 100 | ForEach-Object { $_ | ConvertFrom-Json })
if ($detailSnapshots.Count -ne 2) { throw 'Detailed telemetry did not return both samples.' }
$detailFields = @(
    @('ship_battery_native_capacity_pct', 'ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:1', 'percent'),
    @('ship_selector_position', 'L:DUCKWORKS_SWITCH_BAT_Position', 'number'),
    @('cart_selector_position', 'L:DUCKWORKS_SWITCH_BATCART_Position', 'number'),
    @('master_ignition', 'MASTER IGNITION SWITCH', 'bool'),
    @('master_ignition_control', 'L:Duckworks_Master_Ignition', 'number'),
    @('fuel_selector_left', 'L:LeftFuelSelector', 'number'),
    @('fuel_selector_right', 'L:RightFuelSelector', 'number'),
    @('fuel_total_gallons', 'FUEL TOTAL QUANTITY', 'gallons'),
    @('fuel_left_main_gallons', 'FUEL TANK LEFT MAIN QUANTITY', 'gallons'),
    @('fuel_right_main_gallons', 'FUEL TANK RIGHT MAIN QUANTITY', 'gallons'),
    @('fuel_center_gallons', 'FUEL TANK CENTER QUANTITY', 'gallons'),
    @('fuel_center2_gallons', 'FUEL TANK CENTER2 QUANTITY', 'gallons'),
    @('starter_energize_selector', 'L:SWITCH_Starter', 'number'),
    @('starter_mesh_selector', 'L:mesh_Starter', 'number'),
    @('landing_light1_switch', 'LIGHT LANDING:1', 'bool'),
    @('landing_light2_switch', 'LIGHT LANDING:2', 'bool'),
    @('cockpit_dim_factor', 'L:Lovis_Last_Dim_Factor', 'number')
)
foreach ($index in 3,5,21,22) {
    $detailFields += ,@("cockpit_light_pot${index}_pct", "LIGHT POTENTIOMETER:$index", 'percent')
}
foreach ($engine in 1,2) {
    $detailFields += ,@("engine${engine}_starter_active", "GENERAL ENG STARTER ACTIVE:$engine", 'bool')
    $detailFields += ,@("engine${engine}_starter_switch", "GENERAL ENG STARTER:$engine", 'bool')
    $detailFields += ,@("engine${engine}_generator_cut_in_latched", "L:1:Lovis_Gen${engine}_CutIn_Latched", 'bool')
    $detailFields += ,@("engine${engine}_fuel_valve", "GENERAL ENG FUEL VALVE:$engine", 'bool')
    $detailFields += ,@("engine${engine}_fuel_available", "RECIP ENG FUEL AVAILABLE:$engine", 'bool')
    $detailFields += ,@("engine${engine}_native_fuel_selector", "FUEL TANK SELECTOR:$engine", 'number')
    $detailFields += ,@("engine${engine}_magneto_selector", "L:Duckworks_Switch_Magneto_$engine", 'number')
    $detailFields += ,@("engine${engine}_starter_spin_counter", "L:prop$($engine - 1)anim", 'number')
    foreach ($detail in $detailSnapshots) {
        if ($detail.readings.PSObject.Properties.Name -contains "engine${engine}_selected_fuel_gallons") {
            throw 'FUEL SELECTED QUANTITY is indexed by tank selection, not engine.'
        }
    }
}
foreach ($field in $detailFields) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2]) {
        throw "Missing or incorrect detailed electrical definition: $($field[1])"
    }
    foreach ($detail in $detailSnapshots) {
        if ($detail.readings.($field[0]) -ne ($index + 1)) {
            throw "Incorrect detailed electrical output mapping: $($field[0])"
        }
    }
    if ($snapshot.readings.PSObject.Properties.Name -contains $field[0]) {
        throw "Detailed field unexpectedly added to default snapshot: $($field[0])"
    }
}
$rejected = $false
try {
    $null = & $script -SimConnectDllPath $script -IntervalSeconds 1 -IntervalMilliseconds 100
} catch {
    if ($_.Exception.Message -notmatch 'Specify either IntervalSeconds or IntervalMilliseconds') { throw }
    $rejected = $true
}
if (-not $rejected) { throw 'Conflicting intervals were accepted.' }
foreach ($interval in 99,60001) {
    $rejected = $false
    try {
        $null = & $script -SimConnectDllPath $script -IntervalMilliseconds $interval
    } catch [System.Management.Automation.ParameterBindingException] {
        $rejected = $true
    }
    if (-not $rejected) { throw "Out-of-range interval accepted: $interval" }
}
'PASS: electrical and propeller telemetry definitions and snapshot mapping'
'PASS: optional detailed electrical mappings and interval selection'
