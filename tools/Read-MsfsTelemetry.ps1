[CmdletBinding()]
param(
    [ValidateRange(1, 3600)]
    [int]$Samples = 1,

    [ValidateRange(1, 60)]
    [int]$IntervalSeconds = 1,

    [ValidateRange(100, 60000)]
    [int]$IntervalMilliseconds,

    [switch]$ElectricalDetail,

    [switch]$CockpitDetail,

    [switch]$HydraulicDetail,

    [switch]$ModularHydraulicDetail,

    [switch]$TaxiDetail,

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
    @('indicated_airspeed_mph', 'AIRSPEED INDICATED', 'mph'),
    @('ambient_temperature_celsius', 'AMBIENT TEMPERATURE', 'celsius'),
    @('ambient_visibility_meters', 'AMBIENT VISIBILITY', 'meters'),
    @('ambient_in_cloud', 'AMBIENT IN CLOUD', 'bool'),
    @('ambient_precip_state', 'AMBIENT PRECIP STATE', 'mask'),
    @('airframe_frost_pct', 'L:Lovis_Airframe_Frost', 'number'),
    @('ship_battery_temp_celsius', 'L:Lovis_Ship_Battery_Temp_C', 'number'),
    @('ship_battery_freeze_celsius', 'L:Lovis_Ship_Battery_Freeze_C', 'number'),
    @('ambient_pressure_inhg', 'AMBIENT PRESSURE', 'inHg'),
    @('manifold_selector', 'L:DC3_manifold_gauge_select', 'number'),
    @('preheat_status', 'L:Lovis_Preheat_Status', 'number'),
    @('preheat_connected', 'L:Lovis_Preheat_Connected', 'number'),
    @('preheat_remaining_seconds', 'L:Lovis_Preheat_Remaining', 'number'),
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
if ($CockpitDetail) {
    foreach ($control in @(
        @('restore_complete','L:Lovis_Cockpit_Restore_Complete'),
        @('restore_admission','L:Lovis_Cockpit_Restore_Admission'),
        @('flap_isolation','L:FlapSelector'),@('flap_handle','L:FlapHandle'),
        @('autopilot_valve','L:APhydroValve'),
        @('autopilot_emergency','L:Duckworks_Switch_AP_Emergency_Position'),
        @('dg_cage','L:SPERRY_dgcage'),@('compass_lock','L:sperrycomplock'),
        @('heat_enabled','L:Lovis_CabinHeat_Enabled'),@('heat_mix','L:Lovis_CabinHeat_Mix_Pct'),
        @('heat_spill','L:Lovis_CabinHeat_Spill'),@('carb_lock','L:CarbHeatLock'),
        @('pilot_quarter_window','L:DC3_Pilot_window'),@('copilot_quarter_window','L:DC3_CoPilot_window'),
        @('pilot_sliding_window','L:Duckworks_Pilot_sliding_window'),
        @('copilot_sliding_window','L:Duckworks_CoPilot_sliding_window'),
        @('pilot_sliding_window_position','L:Lovis_Window_Pilot_Position'),
        @('copilot_sliding_window_position','L:Lovis_Window_CoPilot_Position'),
        @('pilot_sliding_window_acoustic_open','L:DC3_Pilot_sliding_window'),
        @('copilot_sliding_window_acoustic_open','L:DC3_CoPilot_sliding_window'),
        @('pilot_yoke_hidden','L:XMLVAR_YokeHidden1'),
        @('copilot_yoke_hidden','L:XMLVAR_YokeHidden2'),
        @('beacon_switch','L:LIGHTING_BEACON_1'),
        @('nav1_switch','L:LIGHTING_NAV_1'),@('nav2_switch','L:LIGHTING_NAV_2'),
        @('fire_cover','L:Fire_door'),@('extinguisher_selector','L:ExtinguisherSelector'),
        @('fire_cutoff_cover','L:fuel_oil_cutoffs'),@('extinguisher_pull','L:ExtinguisherPULL'),
        @('emergency_fuel_cutoff','L:FuelCut_emerg'),@('emergency_oil_cutoff','L:OilCut_emerg'),
        @('oil_cutoff_left','L:Left_engine_oilcut'),@('oil_cutoff_right','L:right_engine_oilcut'),
        @('extinguisher_bottle_used','L:Lovis_CO2_Bottle_Used'),
        @('adf_mode','L:XMLVAR_ADF_Mode'),
        @('adf_audio_position','L:Duckworks_Switch_Audio_ADF_Sound'),
        @('dme_audio_position','L:Duckworks_Switch_Audio_DME_Sound'),
        @('marker_audio_position','L:Duckworks_Switch_Audio_MARKER_Sound')
    )) {
        $fields += ,@(('cockpit_'+$control[0]),$control[1],'number')
    }
    foreach ($control in @(
        @('master_ignition','MASTER IGNITION SWITCH','bool'),
        @('windshield_deice','WINDSHIELD DEICE SWITCH','bool'),
        @('boot_valve','STRUCTURAL DEICE SWITCH','bool'),
        @('tailwheel_lock','TAILWHEEL LOCK ON:1','bool'),
        @('attitude_cage','ATTITUDE CAGE','bool'),
        @('attitude_pitch','ATTITUDE INDICATOR PITCH DEGREES','degrees'),
        @('attitude_bank','ATTITUDE INDICATOR BANK DEGREES','degrees'),
        @('suction','SUCTION PRESSURE','inHg'),
        @('transponder_mode','TRANSPONDER STATE:1','enum'),
        @('adf_volume','ADF VOLUME:1','percent'),
        @('adf_audio','ADF SOUND:1','bool'),@('dme_audio','DME SOUND:1','bool'),
        @('marker_audio','MARKER SOUND','bool'),
        @('marker_sensitivity','MARKER BEACON SENSITIVITY HIGH','bool'),
        @('marker_test','MARKER BEACON TEST MUTE','bool')
    )) {
        $fields += ,@(('cockpit_'+$control[0]),$control[1],$control[2])
    }
    foreach ($index in 2,3,4,5,6,7) {
        $fields += ,@("cockpit_cabin_light_$index","L:LIGHTING_CABIN_$index",'number')
    }
    foreach ($index in 3,5,6,21,22) {
        $fields += ,@("cockpit_light_pot_$index","LIGHT POTENTIOMETER:$index",'percent')
    }
    foreach ($engine in 1,2) {
        $fields += ,@("cockpit_engine${engine}_cowl_pct","RECIP ENG COWL FLAP POSITION:$engine",'percent')
        $fields += ,@("cockpit_engine${engine}_carb_heat_pct","GENERAL ENG ANTI ICE POSITION:$engine",'percent')
        $fields += ,@("cockpit_engine${engine}_carb_hold","L:DUCKWORKS_CARB_HEAT_HOLD$engine",'number')
        $fields += ,@("cockpit_engine${engine}_boost_pump","GENERAL ENG FUEL PUMP SWITCH:$engine",'bool')
        $fields += ,@("cockpit_engine${engine}_magneto_left","RECIP ENG LEFT MAGNETO:$engine",'bool')
        $fields += ,@("cockpit_engine${engine}_magneto_right","RECIP ENG RIGHT MAGNETO:$engine",'bool')
        $fields += ,@("cockpit_engine${engine}_blower_high","L:C47_supercharger_eng$engine",'number')
        $fields += ,@("cockpit_com${engine}_volume","COM VOLUME:$engine",'percent')
        $fields += ,@("cockpit_nav${engine}_volume","NAV VOLUME:$engine",'percent')
        $fields += ,@("cockpit_nav${engine}_audio","NAV SOUND:$engine",'bool')
        $fields += ,@("cockpit_nav${engine}_audio_position","L:Duckworks_Switch_NAV_${engine}Sound",'number')
    }
}
if ($TaxiDetail) {
    $fields += ,@('ground_speed_mph', 'GROUND VELOCITY', 'mph')
    $fields += ,@('heading_true_degrees', 'PLANE HEADING DEGREES TRUE', 'degrees')
    $fields += ,@('tailwheel_locked', 'TAILWHEEL LOCK ON', 'bool')
    $fields += ,@('tailwheel_angle_degrees', 'CONTACT POINT STEER ANGLE:0', 'degrees')
    $fields += ,@('center_gear_angle_degrees', 'GEAR CENTER STEER ANGLE', 'degrees')
    $fields += ,@('total_weight_lb', 'TOTAL WEIGHT', 'pounds')
    $fields += ,@('wind_speed_mph', 'AMBIENT WIND VELOCITY', 'mph')
    $fields += ,@('wind_direction_degrees', 'AMBIENT WIND DIRECTION', 'degrees')
    $fields += ,@('body_lateral_velocity_fps', 'VELOCITY BODY X', 'feet per second')
    $fields += ,@('body_forward_velocity_fps', 'VELOCITY BODY Z', 'feet per second')
    $fields += ,@('body_yaw_rate_radians_per_second', 'ROTATION VELOCITY BODY Y', 'radians per second')
    foreach ($index in 0..2) {
        $fields += ,@("contact${index}_on_ground", "CONTACT POINT IS ON GROUND:$index", 'bool')
        $fields += ,@("contact${index}_skidding", "CONTACT POINT IS SKIDDING:$index", 'bool')
        $fields += ,@("contact${index}_skidding_factor", "CONTACT POINT SKIDDING FACTOR:$index", 'percent over 100')
    }
    $fields += ,@('center_wheel_rpm', 'CENTER WHEEL RPM', 'rpm')
    $fields += ,@('left_wheel_rpm', 'LEFT WHEEL RPM', 'rpm')
    $fields += ,@('right_wheel_rpm', 'RIGHT WHEEL RPM', 'rpm')
}
if ($TaxiDetail -or $HydraulicDetail) {
    $fields += ,@('hydraulic_brake_left_pct', 'BRAKE LEFT POSITION', 'percent')
    $fields += ,@('hydraulic_brake_right_pct', 'BRAKE RIGHT POSITION', 'percent')
}
foreach ($field in 'Installed','Ready','Engaged','Input_Ready') {
    $fields += ,@("sperry_$field", "L:Lovis_Sperry_$field", 'bool')
}
foreach ($field in 'Status','Gyro_Spin') {
    $fields += ,@("sperry_$field", "L:Lovis_Sperry_$field", 'number')
}
$fields += ,@('sperry_vacuum_inhg','L:Lovis_Sperry_Vacuum','inHg')
$fields += ,@('sperry_oil_psi','L:Lovis_Sperry_Oil_Psi','psi')
foreach ($axis in 'Rudder','Aileron','Elevator') {
    $fields += ,@("sperry_${axis}_speed","L:Lovis_Sperry_${axis}_Speed",'number')
    $fields += ,@("sperry_${axis}_input_pct","L:Lovis_Sperry_${axis}_Position",'number')
    $fields += ,@("sperry_${axis}_followup_deg","L:Lovis_Sperry_${axis}_Followup",'degrees')
    $fields += ,@("native_${axis}_input_16k","$($axis.ToUpperInvariant()) POSITION",'position 16k')
}
if ($ElectricalDetail) {
    $fields += ,@('ship_battery_native_capacity_pct', 'ELECTRICAL BATTERY ESTIMATED CAPACITY PCT:1', 'percent')
    $fields += ,@('ship_battery_volts', 'ELECTRICAL BATTERY VOLTAGE:1', 'volts')
    $fields += ,@('ship_battery_line_connected', "LINE CONNECTION ON:'Main_Battery_Line'_n", 'bool')
    $fields += ,@('ship_battery_cold_drop_volts', 'L:Lovis_Cold_Ship_Battery_Drop', 'volts')
    $fields += ,@('ship_selector_position', 'L:DUCKWORKS_SWITCH_BAT_Position', 'number')
    $fields += ,@('cart_selector_position', 'L:DUCKWORKS_SWITCH_BATCART_Position', 'number')
    $fields += ,@('master_ignition', 'MASTER IGNITION SWITCH', 'bool')
    $fields += ,@('master_ignition_control', 'L:Duckworks_Master_Ignition', 'number')
    $fields += ,@('fuel_selector_left', 'L:LeftFuelSelector', 'number')
    $fields += ,@('fuel_selector_right', 'L:RightFuelSelector', 'number')
    $fields += ,@('cockpit_restore_admission', 'L:Lovis_Cockpit_Restore_Admission', 'number')
    $fields += ,@('fuel_restore_saved_left', 'L:Lovis_Fuel_Restore_Saved_Left', 'number')
    $fields += ,@('fuel_restore_saved_right', 'L:Lovis_Fuel_Restore_Saved_Right', 'number')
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
if ($HydraulicDetail) {
    $fields += ,@('hydraulic_system_pressure_psi', 'L:Lovis_Hyd_System_Pressure_Psi', 'number')
    $fields += ,@('hydraulic_reservoir_pct', 'L:Lovis_Hyd_Reservoir_Pct', 'number')
    $fields += ,@('hydraulic_effective_reservoir_quarts', 'L:Lovis_Hyd_Effective_Quarts', 'number')
    $fields += ,@('hydraulic_effective_reservoir_pct', 'L:Lovis_Hyd_Effective_Reservoir_Pct', 'number')
    $fields += ,@('hydraulic_cowl_left_available', 'L:Lovis_Hyd_Cowl1Available', 'bool')
    $fields += ,@('hydraulic_cowl_right_available', 'L:Lovis_Hyd_Cowl2Available', 'bool')
    $fields += ,@('hydraulic_native_gear_pressure_psf', 'GEAR HYDRAULIC PRESSURE', 'psf')
    $fields += ,@('hydraulic_native_brake_pressure_psf', 'BRAKE DEPENDENT HYDRAULIC PRESSURE', 'psf')
    $fields += ,@('hydraulic_health_pct', 'L:Lovis_Wear_Hyd_Health', 'number')
    $fields += ,@('system_fault_bits', 'L:Lovis_Fault_Sys', 'number')
    $fields += ,@('hydraulic_bypass_timer_seconds', 'L:Lovis_Hyd_BypassTimer', 'number')
    $fields += ,@('hydraulic_flap_selector', 'L:FlapSelector', 'bool')
    $fields += ,@('hydraulic_flap_handle', 'L:FlapHandle', 'number')
    $fields += ,@('hydraulic_gear_latch', 'L:DC3_Gear_latch', 'bool')
    $fields += ,@('hydraulic_manual_flap_pct', 'L:flap_noncombustioncheck', 'number')
    $fields += ,@('hydraulic_external_flap_active', 'L:Lovis_Hyd_ExternalFlapActive', 'bool')
    $fields += ,@('hydraulic_external_flap_target_pct', 'L:Lovis_Hyd_ExternalFlapTarget', 'number')
    $fields += ,@('hydraulic_native_flap_left_pct', 'TRAILING EDGE FLAPS LEFT PERCENT', 'percent')
    $fields += ,@('hydraulic_native_flap_right_pct', 'TRAILING EDGE FLAPS RIGHT PERCENT', 'percent')
    $fields += ,@('hydraulic_flap_handle_pct', 'FLAPS HANDLE PERCENT', 'percent')
    $fields += ,@('hydraulic_gear_handle', 'GEAR HANDLE POSITION', 'bool')
    $fields += ,@('hydraulic_gear_selector', 'L:Lovis_GearSelector', 'number')
    $fields += ,@('hydraulic_gear_selector_initialized', 'L:Lovis_GearSelector_Initialized', 'bool')
    $fields += ,@('hydraulic_gear_selector_pending', 'L:Lovis_GearSelector_Pending', 'bool')
    $fields += ,@('hydraulic_gear_down_line_psi', 'L:Lovis_Hyd_GearDownLine_Psi', 'number')
    $fields += ,@('hydraulic_gear_left_pct', 'GEAR LEFT POSITION', 'percent')
    $fields += ,@('hydraulic_gear_right_pct', 'GEAR RIGHT POSITION', 'percent')
    $fields += ,@('hydraulic_cowl_left_pct', 'RECIP ENG COWL FLAP POSITION:1', 'percent')
    $fields += ,@('hydraulic_cowl_right_pct', 'RECIP ENG COWL FLAP POSITION:2', 'percent')
    $fields += ,@('hydraulic_ground_speed_mph', 'GPS GROUND SPEED', 'mph')
}
if ($ModularHydraulicDetail) {
    $fields += ,@('modular_reservoir_ratio', "HYDRAULIC RESERVOIR PERCENT:'MainReservoir'_n", 'percent over 100')
    $fields += ,@('modular_reservoir_liters', "HYDRAULIC RESERVOIR QUANTITY:'MainReservoir'_n", 'liters')
    $fields += ,@('modular_accumulator_psi', "HYDRAULIC ACCUMULATOR PRESSURE:'MainAccumulator'_n", 'psi')
    $fields += ,@('modular_accumulator_liters', "HYDRAULIC ACCUMULATOR QUANTITY:'MainAccumulator'_n", 'liters')
    foreach ($pump in 'EnginePump1','EnginePump2','EmergencyHandPump') {
        $fields += ,@("modular_${pump}_active", "HYDRAULIC PUMP ACTIVE:'${pump}'_n", 'bool')
        $fields += ,@("modular_${pump}_psi", "HYDRAULIC PUMP PRESSURE:'${pump}'_n", 'psi')
        $fields += ,@("modular_${pump}_fill_ratio", "HYDRAULIC COMPONENT LIQUID QUANTITY RATIO:'${pump}'_n", 'percent over 100')
    }
    $fields += ,@('modular_MainHydraulicJunction_fill_ratio', "HYDRAULIC COMPONENT LIQUID QUANTITY RATIO:'MainHydraulicJunction'_n", 'percent over 100')
    foreach ($line in 'PumpSuction','HandPumpSuction','EnginePump1Delivery','EnginePump2Delivery','MainHydraulicLine','HandPumpDirectUsers','HandPumpSystemFeed','GearSelectorFeed','GearSelectorReturn') {
        $fields += ,@("modular_${line}_input_psi", "HYDRAULIC LINE INPUT SIDE PRESSURE:'${line}'_n", 'psi')
        $fields += ,@("modular_${line}_output_psi", "HYDRAULIC LINE OUTPUT SIDE PRESSURE:'${line}'_n", 'psi')
        $fields += ,@("modular_${line}_input_fill_ratio", "HYDRAULIC LINE INPUT SIDE LIQUID QUANTITY RATIO:'${line}'_n", 'percent over 100')
        $fields += ,@("modular_${line}_output_fill_ratio", "HYDRAULIC LINE OUTPUT SIDE LIQUID QUANTITY RATIO:'${line}'_n", 'percent over 100')
    }
    foreach ($valve in 'HandPumpDirectValve','HandPumpSystemValve','EnginePumpSuctionValve','GearSelectorValve','GearReturnValve') {
        $fields += ,@("modular_${valve}_target", "HYDRAULIC VALVE TARGET POS:'${valve}'_n", 'percent over 100')
    }
    foreach ($actuator in 'LandingGear','MainFlaps','MainBrakes','CowlFlap1','CowlFlap2','WindshieldWiper1','WindshieldWiper2') {
        $fields += ,@("modular_${actuator}_active", "HYDRAULIC ACTUATOR ACTIVE:'${actuator}'_n", 'bool')
        $fields += ,@("modular_${actuator}_psi", "HYDRAULIC ACTUATOR PRESSURE:'${actuator}'_n", 'psi')
        $fields += ,@("modular_${actuator}_integrity", "HYDRAULIC ACTUATOR PCT INTEGRITY:'${actuator}'_n", 'percent over 100')
        $fields += ,@("modular_${actuator}_fill_ratio", "HYDRAULIC COMPONENT LIQUID QUANTITY RATIO:'${actuator}'_n", 'percent over 100')
    }
}
foreach ($engine in 1,2) {
    $fields += ,@("engine${engine}_rpm", "GENERAL ENG RPM:$engine", 'rpm')
    $fields += ,@("engine${engine}_combustion", "GENERAL ENG COMBUSTION:$engine", 'bool')
    $fields += ,@("engine${engine}_brake_power_watts", "RECIP ENG BRAKE POWER:$engine", 'watts')
    $fields += ,@("engine${engine}_hydraulic_pressure_psi", "ENG HYDRAULIC PRESSURE:$engine", 'psi')
    $fields += ,@("engine${engine}_throttle_pct", "GENERAL ENG THROTTLE LEVER POSITION:$engine", 'percent')
    $fields += ,@("engine${engine}_manifold_inhg", "RECIP ENG MANIFOLD PRESSURE:$engine", 'inHg')
    $fields += ,@("engine${engine}_manifold_sensed_inhg", "L:1:Lovis_MP${engine}_Sensed", 'number')
    $fields += ,@("engine${engine}_manifold_moisture", "L:1:Lovis_MP${engine}_Moisture", 'number')
    $fields += ,@("engine${engine}_supercharger_active_gear", "RECIP ENG SUPERCHARGER ACTIVE GEAR:$engine", 'number')
    $fields += ,@("engine${engine}_prop_rpm", "PROP RPM:$engine", 'rpm')
    $fields += ,@("engine${engine}_prop_deice_on", "PROP DEICE SWITCH:$engine", 'bool')
    $fields += ,@("engine${engine}_prop_frost_visual_active", "L:Lovis_Prop${engine}_Frost_Visual_Active", 'bool')
    $fields += ,@("engine${engine}_prop_frost_visual_initialized", "L:Lovis_Prop${engine}_Frost_Visual_Initialized", 'bool')
    $fields += ,@("engine${engine}_prop_frost_visual_pct", "L:Lovis_Prop${engine}_Frost_Visual_Pct", 'number')
    $fields += ,@("engine${engine}_carb_celsius", "RECIP CARBURETOR TEMPERATURE:$engine", 'celsius')
    $fields += ,@("engine${engine}_oil_pressure_psi", "ENG OIL PRESSURE:$engine", 'psi')
    $fields += ,@("engine${engine}_oil_celsius", "ENG OIL TEMPERATURE:$engine", 'celsius')
    $fields += ,@("engine${engine}_oil_congeal_pct", "L:Lovis_Eng${engine}_Oil_Congeal", 'number')
    $fields += ,@("engine${engine}_primer_count", "L:DUCKWORKS_PRIMER_COUNT_ENG${engine}", 'number')
    $fields += ,@("engine${engine}_primer_on", "RECIP ENG PRIMER:${engine}", 'bool')
    $fields += ,@("engine${engine}_primer_hold_state", "L:Duckworks_Switch_Primer_${engine}", 'number')
    $fields += ,@("engine${engine}_sputter_sound", "L:Lovis_Eng${engine}_Sputter_Sound", 'bool')
    $fields += ,@("engine${engine}_startup_sound_active", "L:1:Lovis_Eng${engine}_Audio_Startup_Active", 'bool')
    $fields += ,@("engine${engine}_full_start", "L:1:Lovis_Eng${engine}_Audio_Full_Start", 'bool')
    $fields += ,@("engine${engine}_stable_start_seconds", "L:1:Lovis_Eng${engine}_Audio_Stable_Seconds", 'seconds')
    $fields += ,@("engine${engine}_primer_target_turns", "L:Lovis_Primer${engine}_Target", 'number')
    $fields += ,@("engine${engine}_primer_turns", "L:Lovis_Primer${engine}_Turns", 'number')
    $fields += ,@("engine${engine}_primer_active", "L:Lovis_Primer${engine}_Active", 'bool')
    $fields += ,@("engine${engine}_primer_fired", "L:Lovis_Primer${engine}_Fired", 'bool')
    $fields += ,@("engine${engine}_primer_handed", "L:Lovis_Primer${engine}_Handed", 'bool')
    $fields += ,@("engine${engine}_primer_native_mixture", "L:Lovis_Primer${engine}_NativeMixture", 'number')
    $fields += ,@("engine${engine}_visual_cranking_rpm", "L:Lovis_StartVisual_${engine}_RPM", 'rpm')
    $fields += ,@("engine${engine}_starter_on", "GENERAL ENG STARTER:${engine}", 'bool')
    $fields += ,@("engine${engine}_intake_ice_pct", "L:Lovis_Eng${engine}_Intake_Ice", 'number')
    $fields += ,@("engine${engine}_fuel_ice_pct", "L:Lovis_Eng${engine}_Fuel_Ice", 'number')
    $fields += ,@("engine${engine}_cold_power_factor", "L:Lovis_Eng${engine}_Power_Factor", 'number')
    $fields += ,@("engine${engine}_low_cht_seconds", "L:Lovis_Eng${engine}_LowCht_Seconds", 'number')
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
    if ($TaxiDetail) {
        $fields += ,@("engine${engine}_carb_heat_pct", "GENERAL ENG ANTI ICE POSITION:$engine", 'percent')
    }
    $fields += ,@("engine${engine}_pilot_mixture_ratio", "L:DUCKWORKS_MIXTURE${engine}_SET", 'number')
    $fields += ,@("engine${engine}_native_mixture_lever_pct", "GENERAL ENG MIXTURE LEVER POSITION:$engine", 'percent')
    $fields += ,@("engine${engine}_native_mixture_ratio", "RECIP MIXTURE RATIO:$engine", 'ratio')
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
    $fields += ,@("engine${engine}_generator_load_pct", "ELECTRICAL GENALT LOAD:$engine", 'percent')
    $generator = if ($engine -eq 1) { 'LH_Alternator' } else { 'RH_Alternator' }
    $generatorLine = if ($engine -eq 1) { 'LH_Alternator_Line' } else { 'RH_Alternator_Line' }
    $fields += ,@("engine${engine}_generator_breaker_pulled", "ALTERNATOR BREAKER PULLED:'${generator}'_n", 'bool')
    $fields += ,@("engine${engine}_generator_feeder_breaker_pulled", "LINE BREAKER PULLED:'${generatorLine}'_n", 'bool')
    $fields += ,@("engine${engine}_generator_online", "L:Lovis_Gen${engine}_Online", 'bool')
    $fields += ,@("engine${engine}_generator_failure_applied", "L:Lovis_Fail_Gen${engine}_Applied", 'bool')
    $fields += ,@("engine${engine}_generator_isolation_state", "L:1:Lovis_Gen${engine}_Isolation_State", 'number')
    $fields += ,@("engine${engine}_generator_isolation_enabled", "L:1:Lovis_Gen${engine}_Isolation_Enabled", 'number')
    if ($ElectricalDetail) {
        $fields += ,@("engine${engine}_starter_active", "GENERAL ENG STARTER ACTIVE:$engine", 'bool')
        $fields += ,@("engine${engine}_starter_switch", "GENERAL ENG STARTER:$engine", 'bool')
        $fields += ,@("engine${engine}_generator_cut_in_latched", "L:1:Lovis_Gen${engine}_CutIn_Latched", 'bool')
        foreach ($field in 'Time','RPM','Generator_Amps','Generator_Volts','Bus_Volts','Battery_Amps','Ground_Velocity') {
            $unit = switch ($field) {
                'Time' { 'seconds' }
                'RPM' { 'rpm' }
                'Generator_Amps' { 'amperes' }
                'Generator_Volts' { 'volts' }
                'Bus_Volts' { 'volts' }
                'Battery_Amps' { 'amperes' }
                'Ground_Velocity' { 'mph' }
            }
            $fields += ,@("engine${engine}_trip_$($field.ToLowerInvariant())", "L:Lovis_Gen${engine}_Trip_$field", $unit)
        }
        foreach ($field in 'On_Ground','Line_Connected','Avionics','Nav_Lights','Beacon_Lights','Landing_Lights','Pitot_Heat','Boost_Pump','Ship_Master','Cart_Master') {
            $fields += ,@("engine${engine}_trip_$($field.ToLowerInvariant())", "L:Lovis_Gen${engine}_Trip_$field", 'bool')
        }
        $fields += ,@("engine${engine}_pct_max_rpm", "GENERAL ENG PCT MAX RPM:$engine", 'percent')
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
