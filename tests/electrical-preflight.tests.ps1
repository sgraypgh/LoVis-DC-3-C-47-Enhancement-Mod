$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\ElectricalPreflightGuards.ps1')

function New-Snapshot($Time, $Requested, $Received, $Mode) {
    $r = [ordered]@{
        absolute_time_seconds = $Time; motion_simulation = 1; on_ground = 1
        parking_brake = 1; parking_brake_indicator = 1; indicated_airspeed_mph = 0
        maintenance_ready = 2; maintenance_stop_reason = 0; ship_battery_master = 0
        cart_battery_master = 0; external_power_on = 0; main_bus_volts = 0
        battery_charge_pct = 99; ship_battery_load_amps = 0
        starter_energize_selector = 1; starter_mesh_selector = 1
    }
    foreach ($engine in 1,2) {
        foreach ($suffix in 'rpm','combustion','left_magneto','right_magneto','failed',
                'custom_failure','fire','generator_master','generator_connected',
                'generator_bus_volts','generator_load_pct','generator_online',
                'generator_failure_applied','generator_breaker_pulled','generator_isolation_state',
                'generator_isolation_enabled','generator_failure','generator_regulator_failure',
                'generator_relay_tripped','starter_active','starter_switch','starter_spin_counter') {
            $r["engine${engine}_$suffix"] = 0
        }
        $r["engine${engine}_generator_connected"] = 1
        $r["engine${engine}_generator_isolation_enabled"] = 1
        if ($Mode -eq 'Powered') {
            $r["engine${engine}_rpm"] = 1250
            foreach ($suffix in 'combustion','generator_master','generator_online') { $r["engine${engine}_$suffix"] = 1 }
            $r["engine${engine}_generator_bus_volts"] = 28
            $r["engine${engine}_generator_load_pct"] = 27
        }
    }
    if ($Mode -eq 'Powered') { $r.ship_battery_master = 1; $r.main_bus_volts = 28 }
    if ($Mode -eq 'Ship') { $r.ship_battery_master = 1; $r.main_bus_volts = 25 }
    if ($Mode -eq 'Cart') { $r.cart_battery_master = 1; $r.main_bus_volts = 28 }
    [pscustomobject]@{
        readOnly = $true; aircraftTitle = 'Douglas DC-3 Eastern N18124 - Pax Classic'
        requestedUtc = $Requested.ToString('o'); receivedUtc = $Received.ToString('o')
        readings = [pscustomobject]$r
    }
}

$now = [DateTimeOffset]::UtcNow
$natsA = New-Snapshot 100 $now.AddSeconds(-2) $now.AddSeconds(-1.5) 'Cart'
$natsB = New-Snapshot 101 $now.AddSeconds(-1) $now.AddSeconds(-0.5) 'Cart'
$natsA.aircraftTitle = 'Douglas DC-3 JK_C-47_NATS'
$natsB.aircraftTitle = $natsA.aircraftTitle
Assert-ElectricalPreflight $natsA $natsB $natsA.aircraftTitle 'Cart' $now
$natsB.aircraftTitle = 'Douglas DC-3 JK_C-47_NATS Retrofit'
$rejected = $false
try { Assert-ElectricalPreflight $natsA $natsB $natsA.aircraftTitle 'Cart' $now } catch { $rejected = $true }
if (-not $rejected) { throw 'NATS preflight must reject a mismatched title.' }
foreach ($mode in 'Stopped','Ship','Cart','Powered') {
    $a = New-Snapshot 100 $now.AddSeconds(-2) $now.AddSeconds(-1.5) $mode
    $b = New-Snapshot 101 $now.AddSeconds(-1) $now.AddSeconds(-0.5) $mode
    Assert-ElectricalPreflight $a $b $a.aircraftTitle $mode $now
    foreach ($case in 'title','stale','paused','clock','fault','breaker','owner','power','external','missing','engine','generator','ship',
            'energize','mesh','starter','starterSwitch','spin','missingStarter') {
        $bad = New-Snapshot 101 $now.AddSeconds(-1) $now.AddSeconds(-0.5) $mode
        switch ($case) {
            'title' { $bad.aircraftTitle = 'Another Classic' }
            'stale' { $bad.requestedUtc = $now.AddSeconds(-8).ToString('o') }
            'paused' { $bad.readings.motion_simulation = 0 }
            'clock' { $bad.readings.absolute_time_seconds = 100 }
            'fault' { $bad.readings.engine2_generator_failure = 1 }
            'breaker' { $bad.readings.engine1_generator_breaker_pulled = 1 }
            'owner' { $bad.readings.maintenance_ready = 0 }
            'power' { if ($mode -eq 'Cart') { $bad.readings.cart_battery_master = 0 }
                      else { $bad.readings.cart_battery_master = 1 } }
            'external' { $bad.readings.external_power_on = 1 }
            'missing' { $bad.readings.PSObject.Properties.Remove('engine2_rpm') }
            'engine' { if ($mode -in 'Stopped','Ship','Cart') { $bad.readings.engine1_left_magneto = 1 }
                       else { $bad.readings.engine1_rpm = 1199 } }
            'generator' { if ($mode -in 'Stopped','Ship','Cart') { $bad.readings.engine2_generator_master = 1 }
                          else { $bad.readings.engine2_generator_online = 0 } }
            'ship' { if ($mode -in 'Stopped','Cart') { $bad.readings.ship_battery_master = 1 }
                     else { $bad.readings.ship_battery_master = 0 } }
            'energize' { $bad.readings.starter_energize_selector = 0 }
            'mesh' { $bad.readings.starter_mesh_selector = 2 }
            'starter' { $bad.readings.engine1_starter_active = 1 }
            'starterSwitch' { $bad.readings.engine2_starter_switch = 1 }
            'spin' { $bad.readings.engine2_starter_spin_counter = 1 }
            'missingStarter' { $bad.readings.PSObject.Properties.Remove('starter_mesh_selector') }
        }
        $rejected = $false
        try { Assert-ElectricalPreflight $a $bad $a.aircraftTitle $mode $now }
        catch { $rejected = $true }
        if (-not $rejected) { throw "$mode preflight accepted invalid $case." }
    }
}
$a = New-Snapshot 100 $now.AddSeconds(-2) $now.AddSeconds(-1.5) 'Cart'
$b = New-Snapshot 101 $now.AddSeconds(-1) $now.AddSeconds(-0.5) 'Cart'
$a.readings.main_bus_volts = 0
$b.readings.main_bus_volts = 0
Assert-ElectricalPreflight $a $b $a.aircraftTitle 'Cart' $now
$a = New-Snapshot 100 $now.AddSeconds(-2) $now.AddSeconds(-1.5) 'Ship'
$b = New-Snapshot 101 $now.AddSeconds(-1) $now.AddSeconds(-0.5) 'Ship'
$a.readings.starter_energize_selector = 2
$b.readings.starter_energize_selector = 2
Assert-ElectricalPreflight $a $b $a.aircraftTitle 'Ship' $now 2
$b.readings.starter_energize_selector = 1
$rejected = $false
try { Assert-ElectricalPreflight $a $b $a.aircraftTitle 'Ship' $now 2 } catch { $rejected = $true }
if (-not $rejected) { throw 'Energizer preflight must reject an unstable selector.' }
$a = New-Snapshot 100 $now.AddSeconds(-2) $now.AddSeconds(-1.5) 'Stopped'
$b = New-Snapshot 101 $now.AddSeconds(-1) $now.AddSeconds(-0.5) 'Stopped'
foreach ($snapshot in @($a, $b)) {
    $snapshot.readings | Add-Member -NotePropertyName fuel_selector_left -NotePropertyValue 2
    $snapshot.readings | Add-Member -NotePropertyName engine1_native_fuel_selector -NotePropertyValue 2
    $snapshot.readings | Add-Member -NotePropertyName fuel_selector_right -NotePropertyValue 3
    $snapshot.readings | Add-Member -NotePropertyName engine2_native_fuel_selector -NotePropertyValue 20
    foreach ($engine in 1,2) {
        $snapshot.readings | Add-Member -NotePropertyName "engine${engine}_fuel_available" -NotePropertyValue 1
        $snapshot.readings | Add-Member -NotePropertyName "engine${engine}_fuel_valve" -NotePropertyValue 1
    }
    $snapshot.readings | Add-Member -NotePropertyName fuel_left_main_gallons -NotePropertyValue 101
    $snapshot.readings | Add-Member -NotePropertyName fuel_right_main_gallons -NotePropertyValue 101
}
Assert-StartMainFuelRouting $a $b 1
Assert-StartMainFuelRouting $a $b 2
foreach ($case in 'nativeOff','wrongTank','empty','missing','nonfinite','changed','auxiliary',
        'unavailable','valveClosed','missingAvailability','invalidValve') {
    $bad = $b | ConvertTo-Json -Depth 4 | ConvertFrom-Json
    switch ($case) {
        'nativeOff' { $bad.readings.engine2_native_fuel_selector = 0 }
        'wrongTank' { $bad.readings.engine2_native_fuel_selector = 19 }
        'empty' { $bad.readings.fuel_right_main_gallons = 0 }
        'missing' { $bad.readings.PSObject.Properties.Remove('fuel_right_main_gallons') }
        'nonfinite' { $bad.readings.fuel_right_main_gallons = [double]::NaN }
        'changed' { $bad.readings.fuel_selector_right = 2; $bad.readings.engine2_native_fuel_selector = 19 }
        'auxiliary' { $bad.readings.fuel_selector_right = 4; $bad.readings.engine2_native_fuel_selector = 5 }
        'unavailable' { $bad.readings.engine2_fuel_available = 0 }
        'valveClosed' { $bad.readings.engine2_fuel_valve = 0 }
        'missingAvailability' { $bad.readings.PSObject.Properties.Remove('engine2_fuel_available') }
        'invalidValve' { $bad.readings.engine2_fuel_valve = 2 }
    }
    $rejected = $false
    try { Assert-StartMainFuelRouting $a $bad 2 } catch { $rejected = $true }
    if (-not $rejected) { throw "Start fuel check accepted invalid $case." }
}
$bad = $a | ConvertTo-Json -Depth 4 | ConvertFrom-Json
$bad.readings.engine1_native_fuel_selector = 0
$rejected = $false
try { Assert-StartMainFuelRouting $bad $b 1 } catch { $rejected = $true }
if (-not $rejected) { throw 'Start fuel check must reject a mismatch in the earlier sample.' }
$bad = $a | ConvertTo-Json -Depth 4 | ConvertFrom-Json
$bad.readings.engine1_fuel_available = 0
$rejected = $false
try { Assert-StartMainFuelRouting $bad $b 1 } catch { $rejected = $true }
if (-not $rejected) { throw 'Start fuel check must reject unavailable fuel in the earlier sample.' }
'PASS: stopped, SHIP, CART and powered preflight guards reject unsafe or incomplete snapshots.'
'PASS: start fuel check rejects mismatched, unstable, unsupported or empty main-tank selections.'
