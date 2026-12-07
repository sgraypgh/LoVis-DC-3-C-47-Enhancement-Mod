function Assert-ElectricalPreflight {
    param($Earlier, $Current, [string]$ExpectedTitle, [string]$Mode,
        [DateTimeOffset]$NowUtc = [DateTimeOffset]::UtcNow,
        [ValidateSet(0,1,2)][int]$ExpectedEnergizeSelector = 1)

    if ([string]::IsNullOrWhiteSpace($ExpectedTitle) -or
        ($ExpectedTitle -notmatch '\bClassic\b' -and $ExpectedTitle -cne 'Douglas DC-3 JK_C-47_NATS') -or
        $Mode -notin 'Stopped', 'Ship', 'Cart', 'Powered' -or
        ($ExpectedEnergizeSelector -ne 1 -and $Mode -ne 'Ship')) {
        throw 'An exact Classic aircraft title and a valid preflight mode are required.'
    }

    $previousReceived = $null
    foreach ($snapshot in @($Earlier, $Current)) {
        if ($null -eq $snapshot -or $snapshot.readOnly -isnot [bool] -or -not $snapshot.readOnly -or
            $snapshot.aircraftTitle -cne $ExpectedTitle) {
            throw 'Both snapshots must be read-only and match the exact aircraft title.'
        }
        $requested = [DateTimeOffset]::MinValue
        $received = [DateTimeOffset]::MinValue
        if (-not [DateTimeOffset]::TryParseExact($snapshot.requestedUtc, 'o',
                [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$requested) -or
            -not [DateTimeOffset]::TryParseExact($snapshot.receivedUtc, 'o',
                [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$received) -or
            $requested -gt $received -or $received -gt $NowUtc -or
            ($NowUtc - $requested).TotalSeconds -gt 5 -or
            ($null -ne $previousReceived -and $requested -lt $previousReceived)) {
            throw 'Snapshots must have valid, recent, sequential timestamps.'
        }
        $previousReceived = $received
        $r = $snapshot.readings
        $fields = @('absolute_time_seconds', 'motion_simulation', 'on_ground', 'parking_brake',
            'parking_brake_indicator', 'indicated_airspeed_mph', 'maintenance_ready',
            'maintenance_stop_reason', 'ship_battery_master', 'cart_battery_master',
            'external_power_on', 'main_bus_volts', 'battery_charge_pct', 'ship_battery_load_amps',
            'starter_energize_selector', 'starter_mesh_selector')
        foreach ($engine in 1,2) {
            foreach ($suffix in 'rpm','combustion','left_magneto','right_magneto','failed',
                    'custom_failure','fire','generator_master','generator_connected',
                    'generator_bus_volts','generator_load_pct','generator_online',
                    'generator_failure_applied','generator_breaker_pulled','generator_isolation_state',
                    'generator_isolation_enabled','generator_failure','generator_regulator_failure',
                    'generator_relay_tripped','starter_active','starter_switch','starter_spin_counter') {
                $fields += "engine${engine}_$suffix"
            }
        }
        foreach ($field in $fields) {
            $property = $r.PSObject.Properties[$field]
            if (-not $property -or $null -eq $property.Value -or
                $property.Value -isnot [ValueType] -or $property.Value -is [bool]) {
                throw "Missing or nonnumeric telemetry: $field."
            }
            $value = [double]$property.Value
            if ([double]::IsNaN($value) -or [double]::IsInfinity($value)) {
                throw "Nonfinite telemetry: $field."
            }
        }
        if ($r.motion_simulation -ne 1 -or $r.on_ground -ne 1 -or
            $r.parking_brake -ne 1 -or $r.parking_brake_indicator -ne 1 -or
            [Math]::Abs($r.indicated_airspeed_mph) -gt 1 -or
            $r.maintenance_ready -ne 2 -or $r.maintenance_stop_reason -ne 0) {
            throw 'Aircraft must be stationary, unpaused, brake-set, and have a ready owner.'
        }
        if ($r.external_power_on -ne 0 -or
            ($Mode -eq 'Cart' -and $r.cart_battery_master -ne 1) -or
            ($Mode -ne 'Cart' -and $r.cart_battery_master -ne 0)) {
            throw 'CART or external power is not in the expected state.'
        }
        if ($r.starter_energize_selector -ne $ExpectedEnergizeSelector -or $r.starter_mesh_selector -ne 1) {
            throw 'Starter selectors do not match the expected energizer and neutral mesh states.'
        }
        foreach ($engine in 1,2) {
            if ($r."engine${engine}_starter_active" -ne 0 -or $r."engine${engine}_starter_switch" -ne 0 -or
                $r."engine${engine}_starter_spin_counter" -ne 0) {
                throw "Engine $engine starter must be inactive and its spin counter clear."
            }
            foreach ($suffix in 'failed','custom_failure','fire','generator_failure',
                    'generator_failure_applied','generator_regulator_failure','generator_relay_tripped') {
                if ($r."engine${engine}_$suffix" -ne 0) {
                    throw "Engine $engine has an active $suffix."
                }
            }
            if ($r."engine${engine}_generator_breaker_pulled" -ne 0 -or
                $r."engine${engine}_generator_isolation_state" -ne 0 -or
                $r."engine${engine}_generator_isolation_enabled" -ne 1) {
                throw "Generator $engine isolation or breaker state is not clear."
            }
            if ($Mode -in 'Stopped','Ship','Cart') {
                if ($r."engine${engine}_rpm" -ne 0 -or $r."engine${engine}_combustion" -ne 0 -or
                    $r."engine${engine}_left_magneto" -ne 0 -or $r."engine${engine}_right_magneto" -ne 0 -or
                    $r."engine${engine}_generator_master" -ne 0) {
                    throw 'Both engines, magnetos and generator masters must be off.'
                }
            } elseif ($r."engine${engine}_rpm" -lt 1200 -or $r."engine${engine}_rpm" -gt 1300 -or
                $r."engine${engine}_combustion" -ne 1 -or $r."engine${engine}_generator_master" -ne 1 -or
                $r."engine${engine}_generator_connected" -ne 1 -or $r."engine${engine}_generator_online" -ne 1 -or
                $r."engine${engine}_generator_bus_volts" -le 0 -or $r."engine${engine}_generator_load_pct" -le 0) {
                throw "Generator $engine does not meet the powered preflight conditions."
            }
        }
        if ($Mode -eq 'Stopped' -and ($r.ship_battery_master -ne 0 -or $r.main_bus_volts -ne 0)) {
            throw 'SHIP and main bus must be off.'
        }
        if ($Mode -eq 'Ship' -and ($r.ship_battery_master -ne 1 -or $r.main_bus_volts -le 18)) {
            throw 'SHIP preflight requires SHIP on and main bus voltage above 18 V.'
        }
        # Permit a dead CART bus so the selector can still be safely returned off.
        if ($Mode -eq 'Cart' -and $r.ship_battery_master -ne 0) {
            throw 'CART preflight requires SHIP off.'
        }
        if ($Mode -eq 'Powered' -and ($r.ship_battery_master -ne 1 -or
                $r.main_bus_volts -lt 27 -or $r.main_bus_volts -gt 29)) {
            throw 'Powered preflight requires SHIP and a 27-29 V main bus.'
        }
    }
    if ($Current.readings.absolute_time_seconds -le $Earlier.readings.absolute_time_seconds) {
        throw 'Simulator time must advance between snapshots.'
    }
}

function Assert-StartMainFuelRouting {
    param($Earlier, $Current, [ValidateSet(1,2)][int]$Engine)

    $selectorName = if ($Engine -eq 1) { 'fuel_selector_left' } else { 'fuel_selector_right' }
    $nativeName = "engine${Engine}_native_fuel_selector"
    $availabilityName = "engine${Engine}_fuel_available"
    $valveName = "engine${Engine}_fuel_valve"
    $previousSelector = $null
    foreach ($snapshot in @($Earlier, $Current)) {
        $r = $snapshot.readings
        foreach ($name in @($selectorName, $nativeName, $availabilityName, $valveName,
                'fuel_left_main_gallons', 'fuel_right_main_gallons')) {
            $property = $r.PSObject.Properties[$name]
            if (-not $property -or $null -eq $property.Value -or
                $property.Value -isnot [ValueType] -or $property.Value -is [bool] -or
                [double]::IsNaN([double]$property.Value) -or [double]::IsInfinity([double]$property.Value)) {
                throw "Missing or invalid fuel telemetry: $name."
            }
        }
        if ($r.$availabilityName -ne 1 -or $r.$valveName -ne 1) {
            throw "Engine $Engine must report fuel available and its fuel valve open."
        }
        $cockpit = $r.$selectorName
        $native = $r.$nativeName
        if ($cockpit -eq 2) {
            if ($native -notin 2,19) { throw "Engine $Engine left-main cockpit and native selectors disagree." }
            $quantity = $r.fuel_left_main_gallons
        } elseif ($cockpit -eq 3) {
            if ($native -notin 3,20) { throw "Engine $Engine right-main cockpit and native selectors disagree." }
            $quantity = $r.fuel_right_main_gallons
        } else {
            throw "Engine $Engine must have a verified main-tank selection; OFF and auxiliary selections are not supported by this check."
        }
        if ($quantity -le 0) { throw "Engine $Engine selected main tank has no reported fuel." }
        if ($null -ne $previousSelector -and $cockpit -ne $previousSelector) {
            throw "Engine $Engine fuel selection changed between snapshots."
        }
        $previousSelector = $cockpit
    }
}
