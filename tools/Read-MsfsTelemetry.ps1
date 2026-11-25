[CmdletBinding()]
param(
    [ValidateRange(1, 3600)]
    [int]$Samples = 1,

    [ValidateRange(1, 60)]
    [int]$IntervalSeconds = 1,

    [ValidateRange(100, 60000)]
    [int]$IntervalMilliseconds,

    [switch]$ElectricalDetail,

    [string]$SimConnectDllPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if ($PSBoundParameters.ContainsKey('IntervalSeconds') -and $PSBoundParameters.ContainsKey('IntervalMilliseconds')) {
    throw 'Specify either IntervalSeconds or IntervalMilliseconds, not both.'
}

if (-not $SimConnectDllPath) {
    $simulators = @(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue)
    if ($simulators.Count -ne 1) {
        throw 'Expected one running MSFS instance. Load the Classic DC-3 first.'
    }
    $clients = @($simulators[0].Modules | Where-Object { $_.ModuleName -eq 'SimConnect.dll' })
    if ($clients.Count -ne 1) {
        throw 'Cannot locate one loaded SimConnect client. Supply -SimConnectDllPath with an installed 64-bit SDK/client DLL.'
    }
    $SimConnectDllPath = $clients[0].FileName
}
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath
if (-not ('Lovis.MsfsTelemetry' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsTelemetry.cs')
}

$fields = @(
    @('absolute_time_seconds', 'ABSOLUTE TIME', 'seconds'),
    @('simulation_rate', 'SIMULATION RATE', 'number'),
    @('motion_simulation', 'MOTION SIMULATION', 'bool'),
    @('on_ground', 'SIM ON GROUND', 'bool'),
    @('parking_brake', 'BRAKE PARKING POSITION', 'bool'),
    @('parking_brake_indicator', 'BRAKE PARKING INDICATOR', 'bool'),
    @('indicated_altitude_feet', 'INDICATED ALTITUDE', 'feet'),
    @('indicated_airspeed_knots', 'AIRSPEED INDICATED', 'knots'),
    @('main_bus_volts', 'ELECTRICAL BUS VOLTAGE:1', 'volts'),
    @('ship_battery_master', 'ELECTRICAL MASTER BATTERY:1', 'bool'),
    @('cart_battery_master', 'ELECTRICAL MASTER BATTERY:2', 'bool'),
    @('external_power_available', 'EXTERNAL POWER AVAILABLE:1', 'bool'),
    @('external_power_on', 'EXTERNAL POWER ON:1', 'bool'),
    @('avionics_master', 'AVIONICS MASTER SWITCH', 'bool'),
    @('avionics_power_available', 'CIRCUIT ON:28', 'bool'),
    @('nav_lights_on', 'LIGHT NAV ON', 'bool'),
    @('beacon_lights_on', 'LIGHT BEACON ON', 'bool'),
    @('landing_lights_on', 'LIGHT LANDING ON', 'bool'),
    @('pitot_heat_on', 'PITOT HEAT', 'bool'),
    @('pitot_heat_power_available', 'CIRCUIT ON:11', 'bool'),
    @('calculated_bus_volts', 'L:Lovis_Calc_Bus_Volts', 'number'),
    @('bus_brightness_factor', 'L:Lovis_Bus_Brightness_Factor', 'number'),
    @('radio_height_feet', 'RADIO HEIGHT', 'feet'),
    @('decision_height_feet', 'DECISION HEIGHT', 'feet'),
    @('altitude_above_ground_feet', 'PLANE ALT ABOVE GROUND', 'feet'),
    @('maintenance_ready', 'L:Lovis_Persistence_Ready', 'number'),
    @('maintenance_stop_reason', 'L:Lovis_Persistence_Stop_Reason', 'number'),
    @('battery_charge_pct', 'L:Lovis_Battery_Charge_Pct', 'number'),
    @('ship_battery_load_amps', 'ELECTRICAL BATTERY LOAD:1', 'amperes'),
    @('hydraulic_pump_count', 'L:hydpumpcount', 'number'),
    @('hydraulic_total_pressure_proxy', 'L:totalhydraulicpress', 'number'),
    @('hydraulic_system_check', 'L:hydsystem_check', 'number'),
    @('hydraulic_fluid_pct', 'L:Lovis_Hyd_Fluid_Pct', 'number'),
    @('hydraulic_shutoff_valve', 'L:HydShutOffValve', 'bool'),
    @('hydraulic_pump_selector', 'L:HydPumpSelectorHandle', 'bool'),
    @('cowl_left_lever', 'L:DC3_lever_cowl_flaps0', 'number'),
    @('cowl_right_lever', 'L:DC3_lever_cowl_flaps1', 'number'),
    @('cowl_left_target', 'L:Duckworks_Cowl_Position_1', 'number'),
    @('cowl_right_target', 'L:Duckworks_Cowl_Position_2', 'number'),
    @('overhaul_engine_command', 'L:Lovis_Cmd_Overhaul_Eng', 'number')
)
if ($ElectricalDetail) {
    $fields += ,@('ship_battery_native_capacity_pct', 'ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:1', 'percent')
    $fields += ,@('ship_selector_position', 'L:DUCKWORKS_SWITCH_BAT_Position', 'number')
    $fields += ,@('cart_selector_position', 'L:DUCKWORKS_SWITCH_BATCART_Position', 'number')
    $fields += ,@('master_ignition', 'MASTER IGNITION SWITCH', 'bool')
    $fields += ,@('master_ignition_control', 'L:Duckworks_Master_Ignition', 'number')
    $fields += ,@('fuel_selector_left', 'L:LeftFuelSelector', 'number')
    $fields += ,@('fuel_selector_right', 'L:RightFuelSelector', 'number')
    $fields += ,@('fuel_total_gallons', 'FUEL TOTAL QUANTITY', 'gallons')
    $fields += ,@('fuel_left_main_gallons', 'FUEL TANK LEFT MAIN QUANTITY', 'gallons')
    $fields += ,@('fuel_right_main_gallons', 'FUEL TANK RIGHT MAIN QUANTITY', 'gallons')
    $fields += ,@('fuel_center_gallons', 'FUEL TANK CENTER QUANTITY', 'gallons')
    $fields += ,@('fuel_center2_gallons', 'FUEL TANK CENTER2 QUANTITY', 'gallons')
    $fields += ,@('starter_energize_selector', 'L:SWITCH_Starter', 'number')
    $fields += ,@('starter_mesh_selector', 'L:mesh_Starter', 'number')
    $fields += ,@('landing_light1_switch', 'LIGHT LANDING:1', 'bool')
    $fields += ,@('landing_light2_switch', 'LIGHT LANDING:2', 'bool')
    $fields += ,@('cockpit_dim_factor', 'L:Lovis_Last_Dim_Factor', 'number')
    foreach ($index in 3,5,21,22) {
        $fields += ,@("cockpit_light_pot${index}_pct", "LIGHT POTENTIOMETER:$index", 'percent')
    }
}
foreach ($engine in 1,2) {
    $fields += ,@("engine${engine}_rpm", "GENERAL ENG RPM:$engine", 'rpm')
    $fields += ,@("engine${engine}_combustion", "GENERAL ENG COMBUSTION:$engine", 'bool')
    $fields += ,@("engine${engine}_hydraulic_pressure_psi", "ENG HYDRAULIC PRESSURE:$engine", 'psi')
    $fields += ,@("engine${engine}_throttle_pct", "GENERAL ENG THROTTLE LEVER POSITION:$engine", 'percent')
    $fields += ,@("engine${engine}_manifold_inhg", "RECIP ENG MANIFOLD PRESSURE:$engine", 'inHg')
    $fields += ,@("engine${engine}_oil_pressure_psi", "ENG OIL PRESSURE:$engine", 'psi')
    $fields += ,@("engine${engine}_oil_celsius", "ENG OIL TEMPERATURE:$engine", 'celsius')
    $fields += ,@("engine${engine}_native_cht_celsius", "ENG CYLINDER HEAD TEMPERATURE:$engine", 'celsius')
    $fields += ,@("engine${engine}_prop_lever_pct", "GENERAL ENG PROPELLER LEVER POSITION:$engine", 'percent')
    $fields += ,@("engine${engine}_prop_beta_radians", "PROP BETA:$engine", 'radians')
    $fields += ,@("engine${engine}_prop_feather_switch", "PROP FEATHER SWITCH:$engine", 'bool')
    $fields += ,@("engine${engine}_prop_feathered", "PROP FEATHERED:$engine", 'bool')
    $fields += ,@("engine${engine}_custom_feather_button", "L:DC3_propfeather$engine", 'bool')
    $fields += ,@("engine${engine}_failed", "ENG FAILED:$engine", 'bool')
    $fields += ,@("engine${engine}_boost_switch", "GENERAL ENG FUEL PUMP SWITCH:$engine", 'bool')
    $fields += ,@("engine${engine}_native_boost_on", "GENERAL ENG FUEL PUMP ON:$engine", 'bool')
    $fields += ,@("engine${engine}_left_magneto", "RECIP ENG LEFT MAGNETO:$engine", 'bool')
    $fields += ,@("engine${engine}_right_magneto", "RECIP ENG RIGHT MAGNETO:$engine", 'bool')
    $fields += ,@("engine${engine}_pilot_throttle_ratio", "L:DUCKWORKS_THROTTLE${engine}_SET", 'number')
    $fields += ,@("engine${engine}_pilot_mixture_ratio", "L:DUCKWORKS_MIXTURE${engine}_SET", 'number')
    $fields += ,@("engine${engine}_high_blower", "L:C47_supercharger_eng$engine", 'number')
    $fields += ,@("engine${engine}_oil_gallons", "L:Lovis_Eng${engine}_Oil_Gal", 'number')
    $fields += ,@("engine${engine}_health_pct", "L:Lovis_Wear_Eng${engine}_Health", 'number')
    $fields += ,@("engine${engine}_prop_health_pct", "L:Lovis_Wear_Prop${engine}_Health", 'number')
    $fields += ,@("engine${engine}_generator_health_pct", "L:Lovis_Wear_Gen${engine}_Health", 'number')
    $fields += ,@("engine${engine}_generator_master", "GENERAL ENG MASTER ALTERNATOR:$engine", 'bool')
    $fields += ,@("engine${engine}_generator_switch_position", "L:DUCKWORKS_SWITCH_DC_GEN${engine}_Position", 'number')
    $lineIndex = if ($engine -eq 1) { 4 } else { 6 }
    $fields += ,@("engine${engine}_generator_switch", "ELECTRICAL GENERATOR SWITCH:$engine", 'bool')
    $fields += ,@("engine${engine}_generator_active", "ELECTRICAL GENERATOR ACTIVE:$engine", 'bool')
    $fields += ,@("engine${engine}_generator_connected", "LINE CONNECTION ON:$lineIndex", 'bool')
    $fields += ,@("engine${engine}_generator_bus_amps", "ELECTRICAL GENERATOR AMPS:$engine", 'amperes')
    $fields += ,@("engine${engine}_generator_bus_volts", "ELECTRICAL GENERATOR VOLTAGE:$engine", 'volts')
    $fields += ,@("engine${engine}_generator_online", "L:Lovis_Gen${engine}_Online", 'bool')
    $fields += ,@("engine${engine}_generator_failure_applied", "L:Lovis_Fail_Gen${engine}_Applied", 'bool')
    $fields += ,@("engine${engine}_generator_isolation_state", "L:1:Lovis_Gen${engine}_Isolation_State", 'number')
    $fields += ,@("engine${engine}_generator_isolation_enabled", "L:1:Lovis_Gen${engine}_Isolation_Enabled", 'number')
    if ($ElectricalDetail) {
        $fields += ,@("engine${engine}_starter_active", "GENERAL ENG STARTER ACTIVE:$engine", 'bool')
        $fields += ,@("engine${engine}_starter_switch", "GENERAL ENG STARTER:$engine", 'bool')
        $fields += ,@("engine${engine}_generator_cut_in_latched", "L:1:Lovis_Gen${engine}_CutIn_Latched", 'bool')
        $fields += ,@("engine${engine}_fuel_valve", "GENERAL ENG FUEL VALVE:$engine", 'bool')
        $fields += ,@("engine${engine}_fuel_available", "RECIP ENG FUEL AVAILABLE:$engine", 'bool')
        $fields += ,@("engine${engine}_native_fuel_selector", "FUEL TANK SELECTOR:$engine", 'number')
        $fuelPumpLine = if ($engine -eq 1) { 5 } else { 6 }
        $fields += ,@("engine${engine}_fuel_pressure_gauge", "L:DUCKWORKS_FUEL${engine}_PRESSURE_ANIM", 'number')
        $fields += ,@("engine${engine}_fuel_pump_line_connected", "LINE CONNECTION ON:'Fuel_Pump_${fuelPumpLine}_Line'_n", 'bool')
        $fields += ,@("engine${engine}_magneto_selector", "L:Duckworks_Switch_Magneto_$engine", 'number')
        $fields += ,@("engine${engine}_starter_spin_counter", "L:prop$($engine - 1)anim", 'number')
    }
    $fields += ,@("engine${engine}_carb_ice_pct", "L:Lovis_Carb_Ice_$engine", 'number')
    $fields += ,@("engine${engine}_plug_fouling_pct", "L:Lovis_Plug_Foul_$engine", 'number')
    $fields += ,@("engine${engine}_custom_failure", "L:Lovis_Fail_Eng$engine", 'number')
    $fields += ,@("engine${engine}_fire", "L:Lovis_Fire_Eng$engine", 'number')
    $fields += ,@("engine${engine}_fault_bits", "L:Lovis_Fault_Eng$engine", 'number')
    $fields += ,@("engine${engine}_generator_failure", "L:Lovis_Fail_Gen$engine", 'number')
    $fields += ,@("engine${engine}_generator_regulator_failure", "L:Lovis_Fail_GenReg$engine", 'number')
    $fields += ,@("engine${engine}_generator_relay_tripped", "L:Lovis_Gen${engine}_Relay_Tripped", 'number')
    $fields += ,@("engine${engine}_pump_failure", "L:Lovis_Fail_EngFPump$engine", 'number')
    $fields += ,@("engine${engine}_custom_boost_on", "L:Duckworks_Switch_Fuel_Pump_$engine", 'number')
    $fields += ,@("engine${engine}_failure_owned", "L:Lovis_Eng${engine}_Failure_Owned", 'number')
    $fields += ,@("engine${engine}_overheat_count", "L:eng${engine}failcount", 'number')
}
$names = [string[]]@($fields | ForEach-Object { $_[1] })
$units = [string[]]@($fields | ForEach-Object { $_[2] })
$reader = New-Object Lovis.MsfsTelemetry -ArgumentList $SimConnectDllPath,$names,$units
try {
    for ($sample = 0; $sample -lt $Samples; $sample++) {
        $requestedUtc = [DateTime]::UtcNow.ToString('o')
        $title = ''
        $values = $reader.ReadSnapshot([ref]$title)
        $readings = [ordered]@{}
        for ($i = 0; $i -lt $fields.Count; $i++) {
            $readings[$fields[$i][0]] = $values[$i]
        }
        [ordered]@{
            requestedUtc = $requestedUtc
            receivedUtc = [DateTime]::UtcNow.ToString('o')
            aircraftTitle = $title
            readOnly = $true
            readings = $readings
        } | ConvertTo-Json -Depth 3 -Compress
        if ($sample + 1 -lt $Samples) {
            if ($PSBoundParameters.ContainsKey('IntervalMilliseconds')) {
                Start-Sleep -Milliseconds $IntervalMilliseconds
            } else {
                Start-Sleep -Seconds $IntervalSeconds
            }
        }
    }
} finally {
    $reader.Dispose()
}
