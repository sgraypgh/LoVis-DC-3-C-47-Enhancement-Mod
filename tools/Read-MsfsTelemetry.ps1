[CmdletBinding()]
param(
    [ValidateRange(1, 3600)]
    [int]$Samples = 1,

    [ValidateRange(1, 60)]
    [int]$IntervalSeconds = 1,

    [string]$SimConnectDllPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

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
    @('on_ground', 'SIM ON GROUND', 'bool'),
    @('parking_brake', 'BRAKE PARKING POSITION', 'bool'),
    @('parking_brake_indicator', 'BRAKE PARKING INDICATOR', 'bool'),
    @('indicated_altitude_feet', 'INDICATED ALTITUDE', 'feet'),
    @('indicated_airspeed_knots', 'AIRSPEED INDICATED', 'knots'),
    @('main_bus_volts', 'ELECTRICAL MAIN BUS VOLTAGE', 'volts'),
    @('battery_master', 'ELECTRICAL MASTER BATTERY', 'bool'),
    @('battery_charge_pct', 'L:Lovis_Battery_Charge_Pct', 'number'),
    @('overhaul_engine_command', 'L:Lovis_Cmd_Overhaul_Eng', 'number')
)
foreach ($engine in 1,2) {
    $fields += ,@("engine${engine}_rpm", "GENERAL ENG RPM:$engine", 'rpm')
    $fields += ,@("engine${engine}_combustion", "GENERAL ENG COMBUSTION:$engine", 'bool')
    $fields += ,@("engine${engine}_throttle_pct", "GENERAL ENG THROTTLE LEVER POSITION:$engine", 'percent')
    $fields += ,@("engine${engine}_manifold_inhg", "RECIP ENG MANIFOLD PRESSURE:$engine", 'inHg')
    $fields += ,@("engine${engine}_oil_pressure_psi", "ENG OIL PRESSURE:$engine", 'psi')
    $fields += ,@("engine${engine}_oil_celsius", "ENG OIL TEMPERATURE:$engine", 'celsius')
    $fields += ,@("engine${engine}_native_cht_celsius", "ENG CYLINDER HEAD TEMPERATURE:$engine", 'celsius')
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
            Start-Sleep -Seconds $IntervalSeconds
        }
    }
} finally {
    $reader.Dispose()
}
