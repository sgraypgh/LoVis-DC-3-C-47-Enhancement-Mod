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
    @('decision_height_feet', 'DECISION HEIGHT', 'feet'),
    @('ambient_temperature_celsius', 'AMBIENT TEMPERATURE', 'celsius')
)
foreach ($field in $electrical) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $snapshot.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect electrical telemetry mapping: $($field[0])"
    }
}
foreach ($axis in 'Rudder','Aileron','Elevator') {
    foreach ($field in @(
        @("sperry_${axis}_speed","L:Lovis_Sperry_${axis}_Speed",'number'),
        @("sperry_${axis}_input_pct","L:Lovis_Sperry_${axis}_Position",'number'),
        @("sperry_${axis}_followup_deg","L:Lovis_Sperry_${axis}_Followup",'degrees'),
        @("native_${axis}_input_16k","$($axis.ToUpperInvariant()) POSITION",'position 16k')
    )) {
        $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
        if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
            $snapshot.readings.($field[0]) -ne ($index + 1)) {
            throw "Incorrect Sperry telemetry mapping: $($field[0])"
        }
    }
}
'PASS: independent Sperry speed, feedback and native input telemetry mappings'
foreach ($engine in 1,2) {
    $line = if ($engine -eq 1) { 4 } else { 6 }
    $expected = @(
        @('brake_power_watts', "RECIP ENG BRAKE POWER:$engine", 'watts'),
        @('pilot_throttle_ratio', "L:DUCKWORKS_THROTTLE${engine}_SET", 'number'),
        @('prop_rpm', "PROP RPM:$engine", 'rpm'),
        @('carb_celsius', "RECIP CARBURETOR TEMPERATURE:$engine", 'celsius'),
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
$hydraulic = @(
    @('hydraulic_system_pressure_psi', 'L:Lovis_Hyd_System_Pressure_Psi', 'number'),
    @('hydraulic_reservoir_pct', 'L:Lovis_Hyd_Reservoir_Pct', 'number'),
    @('hydraulic_cowl_left_available', 'L:Lovis_Hyd_Cowl1Available', 'bool'),
    @('hydraulic_cowl_right_available', 'L:Lovis_Hyd_Cowl2Available', 'bool'),
    @('hydraulic_native_gear_pressure_psf', 'GEAR HYDRAULIC PRESSURE', 'psf'),
    @('hydraulic_native_brake_pressure_psf', 'BRAKE DEPENDENT HYDRAULIC PRESSURE', 'psf'),
    @('hydraulic_health_pct', 'L:Lovis_Wear_Hyd_Health', 'number'),
    @('system_fault_bits', 'L:Lovis_Fault_Sys', 'number'),
    @('hydraulic_bypass_timer_seconds', 'L:Lovis_Hyd_BypassTimer', 'number'),
    @('hydraulic_flap_selector', 'L:FlapSelector', 'bool'),
    @('hydraulic_flap_handle', 'L:FlapHandle', 'number'),
    @('hydraulic_gear_latch', 'L:DC3_Gear_latch', 'bool'),
    @('hydraulic_manual_flap_pct', 'L:flap_noncombustioncheck', 'number'),
    @('hydraulic_external_flap_active', 'L:Lovis_Hyd_ExternalFlapActive', 'bool'),
    @('hydraulic_external_flap_target_pct', 'L:Lovis_Hyd_ExternalFlapTarget', 'number'),
    @('hydraulic_native_flap_left_pct', 'TRAILING EDGE FLAPS LEFT PERCENT', 'percent'),
    @('hydraulic_native_flap_right_pct', 'TRAILING EDGE FLAPS RIGHT PERCENT', 'percent'),
    @('hydraulic_flap_handle_pct', 'FLAPS HANDLE PERCENT', 'percent'),
    @('hydraulic_gear_handle', 'GEAR HANDLE POSITION', 'bool'),
    @('hydraulic_gear_selector', 'L:Lovis_GearSelector', 'number'),
    @('hydraulic_gear_selector_initialized', 'L:Lovis_GearSelector_Initialized', 'bool'),
    @('hydraulic_gear_selector_pending', 'L:Lovis_GearSelector_Pending', 'bool'),
    @('hydraulic_gear_down_line_psi', 'L:Lovis_Hyd_GearDownLine_Psi', 'number'),
    @('hydraulic_gear_left_pct', 'GEAR LEFT POSITION', 'percent'),
    @('hydraulic_gear_right_pct', 'GEAR RIGHT POSITION', 'percent'),
    @('hydraulic_cowl_left_pct', 'RECIP ENG COWL FLAP POSITION:1', 'percent'),
    @('hydraulic_cowl_right_pct', 'RECIP ENG COWL FLAP POSITION:2', 'percent'),
    @('hydraulic_brake_left_pct', 'BRAKE LEFT POSITION', 'percent'),
    @('hydraulic_brake_right_pct', 'BRAKE RIGHT POSITION', 'percent'),
    @('hydraulic_ground_speed_mph', 'GPS GROUND SPEED', 'mph')
)
$hydraulicSnapshot = & $script -SimConnectDllPath $script -HydraulicDetail | ConvertFrom-Json
if ($hydraulicSnapshot.readings.PSObject.Properties.Name -contains 'hydraulic_cowl_available') {
    throw 'Obsolete aggregate cowl availability must not be reported.'
}
foreach ($field in $hydraulic) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $hydraulicSnapshot.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect hydraulic telemetry mapping: $($field[0])"
    }
    if ($snapshot.readings.PSObject.Properties.Name -contains $field[0]) {
        throw "Hydraulic detail unexpectedly added to default snapshot: $($field[0])"
    }
}
$combined = & $script -SimConnectDllPath $script -HydraulicDetail -ElectricalDetail | ConvertFrom-Json
foreach ($field in @($hydraulic + $detailFields)) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $combined.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect combined telemetry mapping: $($field[0])"
    }
}
$modular = @(
    @('modular_reservoir_ratio', "HYDRAULIC RESERVOIR PERCENT:'MainReservoir'_n", 'percent over 100'),
    @('modular_reservoir_liters', "HYDRAULIC RESERVOIR QUANTITY:'MainReservoir'_n", 'liters'),
    @('modular_accumulator_psi', "HYDRAULIC ACCUMULATOR PRESSURE:'MainAccumulator'_n", 'psi'),
    @('modular_accumulator_liters', "HYDRAULIC ACCUMULATOR QUANTITY:'MainAccumulator'_n", 'liters')
)
foreach ($pump in 'EnginePump1','EnginePump2','EmergencyHandPump') {
    $modular += ,@("modular_${pump}_active", "HYDRAULIC PUMP ACTIVE:'${pump}'_n", 'bool')
    $modular += ,@("modular_${pump}_psi", "HYDRAULIC PUMP PRESSURE:'${pump}'_n", 'psi')
    $modular += ,@("modular_${pump}_fill_ratio", "HYDRAULIC COMPONENT LIQUID QUANTITY RATIO:'${pump}'_n", 'percent over 100')
}
$modular += ,@('modular_MainHydraulicJunction_fill_ratio', "HYDRAULIC COMPONENT LIQUID QUANTITY RATIO:'MainHydraulicJunction'_n", 'percent over 100')
foreach ($line in 'PumpSuction','HandPumpSuction','EnginePump1Delivery','EnginePump2Delivery','MainHydraulicLine','HandPumpDirectUsers','HandPumpSystemFeed','GearSelectorFeed','GearSelectorReturn') {
    $modular += ,@("modular_${line}_input_psi", "HYDRAULIC LINE INPUT SIDE PRESSURE:'${line}'_n", 'psi')
    $modular += ,@("modular_${line}_output_psi", "HYDRAULIC LINE OUTPUT SIDE PRESSURE:'${line}'_n", 'psi')
    $modular += ,@("modular_${line}_input_fill_ratio", "HYDRAULIC LINE INPUT SIDE LIQUID QUANTITY RATIO:'${line}'_n", 'percent over 100')
    $modular += ,@("modular_${line}_output_fill_ratio", "HYDRAULIC LINE OUTPUT SIDE LIQUID QUANTITY RATIO:'${line}'_n", 'percent over 100')
}
foreach ($valve in 'HandPumpDirectValve','HandPumpSystemValve','EnginePumpSuctionValve','GearSelectorValve','GearReturnValve') {
    $modular += ,@("modular_${valve}_target", "HYDRAULIC VALVE TARGET POS:'${valve}'_n", 'percent over 100')
}
foreach ($actuator in 'LandingGear','MainFlaps','MainBrakes','CowlFlap1','CowlFlap2','WindshieldWiper1','WindshieldWiper2') {
    $modular += ,@("modular_${actuator}_active", "HYDRAULIC ACTUATOR ACTIVE:'${actuator}'_n", 'bool')
    $modular += ,@("modular_${actuator}_psi", "HYDRAULIC ACTUATOR PRESSURE:'${actuator}'_n", 'psi')
    $modular += ,@("modular_${actuator}_integrity", "HYDRAULIC ACTUATOR PCT INTEGRITY:'${actuator}'_n", 'percent over 100')
    $modular += ,@("modular_${actuator}_fill_ratio", "HYDRAULIC COMPONENT LIQUID QUANTITY RATIO:'${actuator}'_n", 'percent over 100')
}
$modularSnapshot = & $script -SimConnectDllPath $script -ModularHydraulicDetail | ConvertFrom-Json
foreach ($field in $modular) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $modularSnapshot.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect modular hydraulic telemetry mapping: $($field[0])"
    }
    if ($snapshot.readings.PSObject.Properties.Name -contains $field[0]) {
        throw "Modular hydraulic detail unexpectedly added to default snapshot: $($field[0])"
    }
}
$taxi = @(
    @('ground_speed_mph', 'GROUND VELOCITY', 'mph'),
    @('heading_true_degrees', 'PLANE HEADING DEGREES TRUE', 'degrees'),
    @('hydraulic_brake_left_pct', 'BRAKE LEFT POSITION', 'percent'),
    @('hydraulic_brake_right_pct', 'BRAKE RIGHT POSITION', 'percent'),
    @('tailwheel_locked', 'TAILWHEEL LOCK ON', 'bool'),
    @('tailwheel_angle_degrees', 'CONTACT POINT STEER ANGLE:0', 'degrees'),
    @('center_gear_angle_degrees', 'GEAR CENTER STEER ANGLE', 'degrees'),
    @('total_weight_lb', 'TOTAL WEIGHT', 'pounds'),
    @('wind_speed_mph', 'AMBIENT WIND VELOCITY', 'mph'),
    @('wind_direction_degrees', 'AMBIENT WIND DIRECTION', 'degrees'),
    @('body_lateral_velocity_fps', 'VELOCITY BODY X', 'feet per second'),
    @('body_forward_velocity_fps', 'VELOCITY BODY Z', 'feet per second'),
    @('body_yaw_rate_radians_per_second', 'ROTATION VELOCITY BODY Y', 'radians per second'),
    @('center_wheel_rpm', 'CENTER WHEEL RPM', 'rpm'),
    @('left_wheel_rpm', 'LEFT WHEEL RPM', 'rpm'),
    @('right_wheel_rpm', 'RIGHT WHEEL RPM', 'rpm'),
    @('engine1_carb_heat_pct', 'GENERAL ENG ANTI ICE POSITION:1', 'percent'),
    @('engine2_carb_heat_pct', 'GENERAL ENG ANTI ICE POSITION:2', 'percent')
)
foreach ($contact in 0..2) {
    $taxi += ,@("contact${contact}_on_ground", "CONTACT POINT IS ON GROUND:$contact", 'bool')
    $taxi += ,@("contact${contact}_skidding", "CONTACT POINT IS SKIDDING:$contact", 'bool')
    $taxi += ,@("contact${contact}_skidding_factor", "CONTACT POINT SKIDDING FACTOR:$contact", 'percent over 100')
}
$taxiSnapshot = & $script -SimConnectDllPath $script -TaxiDetail | ConvertFrom-Json
if (-not $taxiSnapshot.readOnly) { throw 'Taxi snapshot must be read-only.' }
foreach ($field in $taxi) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $taxiSnapshot.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect taxi telemetry mapping: $($field[0])"
    }
    if ($snapshot.readings.PSObject.Properties.Name -contains $field[0]) {
        throw "Taxi detail unexpectedly added to default snapshot: $($field[0])"
    }
}
$allDetails = & $script -SimConnectDllPath $script -HydraulicDetail -ElectricalDetail -ModularHydraulicDetail -TaxiDetail | ConvertFrom-Json
foreach ($field in @($hydraulic + $detailFields + $modular + $taxi)) {
    $index = [Array]::IndexOf([Lovis.MsfsTelemetry]::Names, $field[1])
    if ($index -lt 0 -or [Lovis.MsfsTelemetry]::Units[$index] -ne $field[2] -or
        $allDetails.readings.($field[0]) -ne ($index + 1)) {
        throw "Incorrect combined modular telemetry mapping: $($field[0])"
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
'PASS: optional hydraulic detail mappings'
'PASS: optional modular hydraulic mappings'
'PASS: optional read-only taxi mappings and combination with other details'
