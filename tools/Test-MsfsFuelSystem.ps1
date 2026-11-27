[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [string]$ExpectedTitle,
    [string]$SimConnectDllPath,
    [switch]$RoutingMatrix,
    [switch]$Run
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not $SimConnectDllPath) {
    $simulators = @(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue)
    if ($simulators.Count -ne 1) { throw 'Expected one running MSFS instance.' }
    $clients = @($simulators[0].Modules | Where-Object { $_.ModuleName -eq 'SimConnect.dll' })
    if ($clients.Count -ne 1) { throw 'Cannot locate one loaded SimConnect client DLL.' }
    $SimConnectDllPath = $clients[0].FileName
}
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath

function Read-FuelPair {
    $samples = @(& (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -ElectricalDetail `
        -HydraulicDetail -Samples 2 -IntervalSeconds 1 -SimConnectDllPath $SimConnectDllPath |
        ForEach-Object { $_ | ConvertFrom-Json -ErrorAction Stop })
    if ($samples.Count -ne 2) { throw 'Expected two fuel telemetry snapshots.' }
    if ([double]$samples[1].readings.absolute_time_seconds -le
        [double]$samples[0].readings.absolute_time_seconds) {
        throw 'Simulator time did not advance between fuel snapshots.'
    }
    return $samples
}

function Get-Reading($Readings, [string]$Name) {
    $property = $Readings.PSObject.Properties[$Name]
    if (-not $property -or $null -eq $property.Value) {
        throw "Missing fuel telemetry: $Name."
    }
    return $property.Value
}

function Assert-FuelStationary($Samples, [bool]$CartOn) {
    foreach ($sample in $Samples) {
        if ($sample.readOnly -isnot [bool] -or -not $sample.readOnly -or
            $sample.aircraftTitle -cne $ExpectedTitle) {
            throw 'Fuel preflight requires read-only samples for the exact aircraft title.'
        }
        $r = $sample.readings
        $expected = @{
            motion_simulation = 1
            on_ground = 1
            parking_brake = 1
            parking_brake_indicator = 1
            maintenance_ready = 2
            maintenance_stop_reason = 0
            ship_battery_master = 0
            ship_selector_position = 1
            external_power_on = 0
            master_ignition = 0
            master_ignition_control = 0
            starter_energize_selector = 1
            starter_mesh_selector = 1
        }
        if ($CartOn) {
            $expected.cart_battery_master = 1
            $expected.cart_selector_position = 0
        } else {
            $expected.cart_battery_master = 0
            $expected.cart_selector_position = 1
        }
        foreach ($name in $expected.Keys) {
            if ((Get-Reading $r $name) -ne $expected[$name]) {
                throw "Fuel preflight refused: unexpected $name state."
            }
        }
        if ([Math]::Abs([double](Get-Reading $r 'indicated_airspeed_knots')) -gt 1 -or
            [double](Get-Reading $r 'hydraulic_ground_speed_knots') -ge 0.1) {
            throw 'Fuel preflight refused: aircraft is not stationary within the CART interlock.'
        }
        if ($CartOn) {
            if ([double](Get-Reading $r 'main_bus_volts') -le 14.5 -or
                [double](Get-Reading $r 'calculated_bus_volts') -le 14.5) {
                throw 'CART did not establish sufficient fuel-pump bus voltage.'
            }
        } elseif ([double](Get-Reading $r 'main_bus_volts') -gt 0.1 -or
            [double](Get-Reading $r 'calculated_bus_volts') -gt 0.1) {
            throw 'Fuel preflight refused: both native and modeled bus must be off.'
        }
        foreach ($engine in 1,2) {
            foreach ($suffix in 'rpm','combustion','starter_active','starter_switch',
                    'starter_spin_counter','failed','custom_failure','fire','fault_bits',
                    'pump_failure','failure_owned','left_magneto','right_magneto') {
                if ([double](Get-Reading $r "engine${engine}_$suffix") -ne 0) {
                    throw "Fuel preflight refused: Engine $engine $suffix is not clear."
                }
            }
            if ([double](Get-Reading $r "engine${engine}_fuel_valve") -ne 1 -or
                [double](Get-Reading $r "engine${engine}_fuel_pump_line_connected") -ne 1) {
                throw "Fuel preflight refused: Engine $engine fuel valve or pump line is not normal."
            }
        }
        if ([double](Get-Reading $r 'fuel_left_main_gallons') -le 0 -or
            [double](Get-Reading $r 'fuel_right_main_gallons') -le 0) {
            throw 'Fuel preflight refused: both main tanks must contain fuel.'
        }
    }
}

function Assert-FuelOff($Samples) {
    Assert-FuelStationary $Samples $false
    foreach ($sample in $Samples) {
        $r = $sample.readings
        foreach ($name in 'fuel_selector_left','fuel_selector_right',
                'engine1_native_fuel_selector','engine2_native_fuel_selector',
                'engine1_boost_switch','engine2_boost_switch',
                'engine1_native_boost_on','engine2_native_boost_on',
                'engine1_custom_boost_on','engine2_custom_boost_on',
                'engine1_fuel_available','engine2_fuel_available') {
            if ([double](Get-Reading $r $name) -ne 0) {
                throw "Expected $name to be OFF."
            }
        }
    }
}

function Assert-LeftMainAndPumps($Samples, [int]$ActiveEngine, [int]$ExpectedPumpState) {
    Assert-FuelStationary $Samples $true
    foreach ($sample in $Samples) {
        $r = $sample.readings
        if ([double](Get-Reading $r 'fuel_selector_left') -ne 2 -or
            [double](Get-Reading $r 'fuel_selector_right') -ne 2) {
            throw 'Both cockpit selectors must indicate LEFT MAIN.'
        }
        foreach ($engine in 1,2) {
            $native = [double](Get-Reading $r "engine${engine}_native_fuel_selector")
            if ($native -notin 2,19 -or
                [double](Get-Reading $r "engine${engine}_fuel_available") -ne 1) {
                throw "Engine $engine did not confirm LEFT MAIN routing and fuel availability."
            }
            $expected = if ($engine -eq $ActiveEngine) { $ExpectedPumpState } else { 0 }
            if ([double](Get-Reading $r "engine${engine}_boost_switch") -ne $expected -or
                [double](Get-Reading $r "engine${engine}_native_boost_on") -ne $expected) {
                throw "Boost pump $engine does not match the isolated test state."
            }
        }
    }
}

function Assert-RoutingStage($Samples, [int]$ActiveEngine, [int]$Position) {
    Assert-FuelStationary $Samples $true
    $routes = @{
        0 = @{ native = @(0); tank = $null }
        1 = @{ native = @(4,6); tank = 'fuel_center_gallons' }
        2 = @{ native = @(2,19); tank = 'fuel_left_main_gallons' }
        3 = @{ native = @(3,20); tank = 'fuel_right_main_gallons' }
        4 = @{ native = @(5,7); tank = 'fuel_center2_gallons' }
    }
    foreach ($sample in $Samples) {
        $r = $sample.readings
        foreach ($engine in 1,2) {
            $positionForEngine = if ($engine -eq $ActiveEngine) { $Position } else { 0 }
            $route = $routes[$positionForEngine]
            $cockpit = if ($engine -eq 1) { 'fuel_selector_left' } else { 'fuel_selector_right' }
            $available = if ($positionForEngine -eq 0) { 0 } else { 1 }
            if ([double](Get-Reading $r $cockpit) -ne $positionForEngine -or
                [double](Get-Reading $r "engine${engine}_native_fuel_selector") -notin $route.native -or
                [double](Get-Reading $r "engine${engine}_fuel_available") -ne $available) {
                throw "Engine $engine selector or fuel availability did not match position $positionForEngine."
            }
            foreach ($suffix in 'boost_switch','native_boost_on','custom_boost_on') {
                if ([double](Get-Reading $r "engine${engine}_$suffix") -ne 0) {
                    throw "Engine $engine boost pump must remain off during routing checks."
                }
            }
            if ($route.tank) {
                $quantity = [double](Get-Reading $r $route.tank)
                $selected = [double](Get-Reading $r "engine${engine}_selected_fuel_gallons")
                if ($quantity -le 0 -or [Math]::Abs($quantity - $selected) -gt 0.1) {
                    throw "Engine $engine selected quantity $selected does not match $($route.tank) quantity $quantity."
                }
            }
        }
    }
}

function Get-IndicatedFuelPressure($Readings, [int]$Engine) {
    $pressure = [double](Get-Reading $Readings "engine${Engine}_fuel_pressure_gauge")
    $bus = if ([double](Get-Reading $Readings 'maintenance_ready') -eq 2) {
        [double](Get-Reading $Readings 'calculated_bus_volts')
    } else {
        [double](Get-Reading $Readings 'main_bus_volts')
    }
    $pumpOn = [double](Get-Reading $Readings "engine${Engine}_native_boost_on") -eq 1 -or
        [double](Get-Reading $Readings "engine${Engine}_custom_boost_on") -eq 1
    $lineConnected = [double](Get-Reading $Readings "engine${Engine}_fuel_pump_line_connected") -eq 1
    $fuelSelected = [double](Get-Reading $Readings "engine${Engine}_native_fuel_selector") -ne 0
    $fuelPresent = [double](Get-Reading $Readings "engine${Engine}_selected_fuel_gallons") -gt 0
    if ($pumpOn -and $bus -gt 14.5 -and $lineConnected -and $fuelSelected -and $fuelPresent) {
        if ([double](Get-Reading $Readings "engine${Engine}_combustion") -eq 1) {
            $pressure += 2.5
        } else {
            $pressure = [Math]::Max($pressure, 14.5)
        }
    }
    return [Math]::Min(24.0, [Math]::Max(0.0, $pressure))
}

function New-StageSummary([string]$Stage, $Samples) {
    $r = $Samples[-1].readings
    [pscustomobject]@{
        stage = $Stage
        cart = $r.cart_battery_master
        mainBusVolts = $r.main_bus_volts
        cockpitSelectors = "$($r.fuel_selector_left)/$($r.fuel_selector_right)"
        nativeSelectors = "$($r.engine1_native_fuel_selector)/$($r.engine2_native_fuel_selector)"
        selectedGallons = "$($r.engine1_selected_fuel_gallons)/$($r.engine2_selected_fuel_gallons)"
        fuelAvailable = "$($r.engine1_fuel_available)/$($r.engine2_fuel_available)"
        boostSwitches = "$($r.engine1_boost_switch)/$($r.engine2_boost_switch)"
        boostPumps = "$($r.engine1_native_boost_on)/$($r.engine2_native_boost_on)"
        modeledGaugePsi = "$(Get-IndicatedFuelPressure $r 1)/$(Get-IndicatedFuelPressure $r 2)"
        mainTankGallons = "$($r.fuel_left_main_gallons)/$($r.fuel_right_main_gallons)"
        auxiliaryTankGallons = "$($r.fuel_center_gallons)/$($r.fuel_center2_gallons)"
        maintenanceReady = $r.maintenance_ready
        maintenanceStopReason = $r.maintenance_stop_reason
    }
}

$initial = @(Read-FuelPair)
Assert-FuelOff $initial
if ($RoutingMatrix) {
    foreach ($sample in $initial) {
        foreach ($tank in 'fuel_center_gallons','fuel_center2_gallons') {
            if ([double](Get-Reading $sample.readings $tank) -le 0) {
                throw "Fuel routing preflight refused: $tank must contain fuel."
            }
        }
    }
}
$initialLeftGallons = [double]$initial[-1].readings.fuel_left_main_gallons
$initialRightGallons = [double]$initial[-1].readings.fuel_right_main_gallons
$initialCenterGallons = [double]$initial[-1].readings.fuel_center_gallons
$initialCenter2Gallons = [double]$initial[-1].readings.fuel_center2_gallons
$action = if ($RoutingMatrix) {
    'Power CART and check main and auxiliary selections on each engine, then restore OFF'
} else {
    'Power CART, select LEFT MAIN on both engines, test each boost pump separately, then restore OFF'
}
if (-not $Run -or -not $PSCmdlet.ShouldProcess($ExpectedTitle,
        $action)) {
    Write-Output 'PRECHECK ONLY: no simulator control event sent.'
    return
}

if (-not ('Lovis.MsfsFuelControlWriter' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsFuelControlWriter.cs')
}
if (-not ('Lovis.MsfsBoostPumpEvents' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsBoostPumpEvents.cs')
}

$control = $null
$pumpWriters = @{}
$stages = @()
$routeBaseline = @{}
try {
    $control = New-Object Lovis.MsfsFuelControlWriter -ArgumentList $SimConnectDllPath
    if (-not $RoutingMatrix) {
        $pumpWriters[1] = New-Object Lovis.MsfsBoostPumpEvents -ArgumentList $SimConnectDllPath,1
        $pumpWriters[2] = New-Object Lovis.MsfsBoostPumpEvents -ArgumentList $SimConnectDllPath,2
    }

    $control.SetCart($true)
    Start-Sleep -Milliseconds 1500
    $control.CheckMessages()
    $cartOn = @(Read-FuelPair)
    Assert-FuelStationary $cartOn $true
    $stages += New-StageSummary 'CART on, pumps and selectors off' $cartOn

    if ($RoutingMatrix) {
        Assert-RoutingStage $cartOn 0 0
        foreach ($engine in 1,2) {
            foreach ($position in 2,3,1,4) {
                $control.SetFuelSelector($engine, $position)
                Start-Sleep -Milliseconds 1200
                $control.CheckMessages()
                $selected = @(Read-FuelPair)
                $stages += New-StageSummary "Engine $engine selector position $position" $selected
                Assert-RoutingStage $selected $engine $position
                $control.SetFuelSelector($engine, 0)
                Start-Sleep -Milliseconds 1200
                $control.CheckMessages()
                $off = @(Read-FuelPair)
                $stages += New-StageSummary "Engine $engine selector returned OFF" $off
                Assert-RoutingStage $off 0 0
            }
        }
    } else {
    $control.SetFuelSelector(1,2)
    $control.SetFuelSelector(2,2)
    Start-Sleep -Milliseconds 1200
    $control.CheckMessages()
    $leftMain = @(Read-FuelPair)
    Assert-LeftMainAndPumps $leftMain 0 0
    $stages += New-StageSummary 'LEFT MAIN selected on both engines' $leftMain
    $routeBaseline[1] = Get-IndicatedFuelPressure $leftMain[-1].readings 1
    $routeBaseline[2] = Get-IndicatedFuelPressure $leftMain[-1].readings 2

    foreach ($engine in 1,2) {
        $pumpWriters[$engine].Toggle()
        Start-Sleep -Milliseconds 1200
        $pumpWriters[$engine].CheckMessages()
        $pumpOn = @(Read-FuelPair)
        Assert-LeftMainAndPumps $pumpOn $engine 1
        $pressure = Get-IndicatedFuelPressure $pumpOn[-1].readings $engine
        if ($pressure -lt 14.5) {
            $r = $pumpOn[-1].readings
            throw "Engine $engine boost pressure indication was below 14.5 PSI: modeled=$pressure, raw=$($r."engine${engine}_fuel_pressure_gauge"), bus=$($r.calculated_bus_volts), nativePump=$($r."engine${engine}_native_boost_on"), customPump=$($r."engine${engine}_custom_boost_on"), line=$($r."engine${engine}_fuel_pump_line_connected"), selector=$($r."engine${engine}_native_fuel_selector")."
        }
        $stages += New-StageSummary "Engine $engine pump on alone" $pumpOn

        $pumpWriters[$engine].Toggle()
        Start-Sleep -Milliseconds 1200
        $pumpWriters[$engine].CheckMessages()
        $pumpOff = @(Read-FuelPair)
        Assert-LeftMainAndPumps $pumpOff 0 0
        if ([Math]::Abs((Get-IndicatedFuelPressure $pumpOff[-1].readings $engine) -
                $routeBaseline[$engine]) -gt 0.5) {
            throw "Engine $engine pressure indication did not return to its pump-off baseline."
        }
        $stages += New-StageSummary "Engine $engine pump off verified" $pumpOff
    }
    }
}
finally {
    try {
        if ($control) {
            try {
                $current = @(Read-FuelPair)
                foreach ($engine in 1,2) {
                    $switch = [double](Get-Reading $current[-1].readings "engine${engine}_boost_switch")
                    $pumpOn = [double](Get-Reading $current[-1].readings "engine${engine}_native_boost_on")
                    if ($switch -eq 1 -and $pumpOn -eq 1) {
                        if (-not $pumpWriters.ContainsKey($engine)) {
                            throw "Engine $engine pump is on, but its event connection is unavailable."
                        }
                        $pumpWriters[$engine].Toggle()
                        Start-Sleep -Milliseconds 1200
                        $pumpWriters[$engine].CheckMessages()
                    } elseif ($switch -ne 0 -or $pumpOn -ne 0) {
                        throw "Engine $engine pump readbacks disagree; no toggle retry issued."
                    }
                }
            }
            finally {
                try { $control.SetFuelSelector(1,0) }
                finally {
                    try { $control.SetFuelSelector(2,0) }
                    finally {
                        $control.SetCart($false)
                        $control.CheckMessages()
                        Start-Sleep -Milliseconds 1500
                        $final = @(Read-FuelPair)
                        Assert-FuelOff $final
                        if ([Math]::Abs([double]$final[-1].readings.fuel_left_main_gallons -
                                $initialLeftGallons) -gt 0.01 -or
                            [Math]::Abs([double]$final[-1].readings.fuel_right_main_gallons -
                                $initialRightGallons) -gt 0.01 -or
                            [Math]::Abs([double]$final[-1].readings.fuel_center_gallons -
                                $initialCenterGallons) -gt 0.01 -or
                            [Math]::Abs([double]$final[-1].readings.fuel_center2_gallons -
                                $initialCenter2Gallons) -gt 0.01) {
                            throw 'Tank quantities changed during the engine-stopped fuel check.'
                        }
                        $stages += New-StageSummary 'All controls restored OFF' $final
                        Write-Output ($stages | ConvertTo-Json -Depth 6 -Compress)
                    }
                }
            }
        }
    }
    finally {
        foreach ($engine in 1,2) {
            if ($pumpWriters.ContainsKey($engine)) { $pumpWriters[$engine].Dispose() }
        }
        if ($control) { $control.Dispose() }
    }
}
