function Assert-PumpTestLocation {
    param($Snapshot, [string]$ExpectedTitle)
    if (-not $Snapshot.readOnly -or $Snapshot.aircraftTitle -ne $ExpectedTitle -or
        $Snapshot.aircraftTitle -notmatch '\bClassic\b') {
        throw 'A matching Classic aircraft snapshot is required.'
    }
    $r = $Snapshot.readings
    if ($r.on_ground -ne 1 -or $r.parking_brake -ne 1 -or
        [Math]::Abs($r.indicated_airspeed_knots) -gt 1) {
        throw 'The aircraft must be stationary on the ground with parking brake set.'
    }
    foreach ($engine in 1,2) {
        if ($r."engine${engine}_rpm" -ge 50 -or $r."engine${engine}_combustion" -ne 0) {
            throw 'Both engines must be stopped before a pump-failure test or recovery.'
        }
    }
}

function Assert-PumpTestBaseline {
    param($Snapshot, [int]$Engine)
    if ($Engine -notin 1,2) { throw 'Engine must be 1 or 2.' }
    $r = $Snapshot.readings
    foreach ($suffix in 'failed','custom_failure','fire','pump_failure','failure_owned',
                        'native_boost_on','custom_boost_on') {
        if ($r."engine${Engine}_$suffix" -ne 0) {
            throw "Engine $Engine already has an active $suffix; no test fault was injected."
        }
    }
}

function Assert-PoweredBoostBaseline {
    param($Snapshot, [int]$Engine)
    Assert-PumpTestBaseline $Snapshot $Engine
    if ($Snapshot.readings.main_bus_volts -le 18 -or $Snapshot.readings."engine${Engine}_boost_switch" -ne 0) {
        throw 'Powered boost testing requires main bus voltage above 18 V and the target boost switch off.'
    }
}

function Test-PoweredBoostBypass {
    param($Snapshot, [int]$Engine)
    $r = $Snapshot.readings
    if ($r."engine${Engine}_pump_failure" -ne 1 -or
        $r."engine${Engine}_custom_failure" -ne 0 -or
        $r."engine${Engine}_fire" -ne 0) {
        throw 'The test pump flag changed or another engine failure became active.'
    }
    return ($r.main_bus_volts -gt 18 -and
        ($r."engine${Engine}_native_boost_on" -eq 1 -or $r."engine${Engine}_custom_boost_on" -eq 1) -and
        $r."engine${Engine}_failed" -eq 0 -and $r."engine${Engine}_failure_owned" -eq 0)
}

function Assert-UnpoweredBoostBaseline {
    param($Snapshot, [int]$Engine)
    Assert-PumpTestBaseline $Snapshot $Engine
    $r = $Snapshot.readings
    if ($r.main_bus_volts -gt 18 -or $r."engine${Engine}_boost_switch" -ne 1) {
        throw 'Unpowered boost testing requires the target boost switch on and main bus voltage at or below 18 V.'
    }
}

function Assert-UnpoweredBoostFailure {
    param($Snapshot, [int]$Engine)
    $r = $Snapshot.readings
    if ($r.main_bus_volts -gt 18 -or $r."engine${Engine}_boost_switch" -ne 1 -or
        $r."engine${Engine}_pump_failure" -ne 1 -or
        $r."engine${Engine}_failed" -ne 1 -or $r."engine${Engine}_failure_owned" -ne 1 -or
        $r."engine${Engine}_custom_failure" -ne 0 -or $r."engine${Engine}_fire" -ne 0) {
        throw 'Unpowered boost test conditions or the expected owned native failure changed.'
    }
}

function Assert-CombinedFailureBaseline {
    param($Snapshot, [int]$Engine)
    if ($Engine -notin 1,2) { throw 'Engine must be 1 or 2.' }
    $r = $Snapshot.readings
    foreach ($suffix in 'failed','custom_failure','fire','pump_failure','failure_owned') {
        if ($r."engine${Engine}_$suffix" -ne 0) {
            throw "Engine $Engine already has an active $suffix."
        }
    }
    Assert-CombinedFailurePower $Snapshot $Engine
}

function Assert-CombinedFailurePower {
    param($Snapshot, [int]$Engine)
    $r = $Snapshot.readings
    if ($r.main_bus_volts -le 18 -or $r."engine${Engine}_boost_switch" -ne 1 -or
        ($r."engine${Engine}_native_boost_on" -ne 1 -and $r."engine${Engine}_custom_boost_on" -ne 1)) {
        throw 'Combined failure testing requires the target boost switch on and powered above 18 V.'
    }
    if ($r."engine${Engine}_fire" -ne 0) {
        throw 'A fire became active during the combined failure test.'
    }
}

function Assert-OverhaulBaseline {
    param($Snapshot)
    if ($Snapshot.readings.parking_brake_indicator -ne 1 -or $Snapshot.readings.overhaul_engine_command -ne 0) {
        throw 'Overhaul testing requires the parking-brake indicator set and no pending overhaul.'
    }
    foreach ($engine in 1,2) {
        Assert-PumpTestBaseline $Snapshot $engine
        if ($Snapshot.readings."engine${engine}_boost_switch" -ne 0) {
            throw 'Both boost switches must be off for the overhaul test.'
        }
    }
}

function Test-EngineOverhaulReset {
    param($Snapshot)
    $r = $Snapshot.readings
    if ($r.overhaul_engine_command -ne 0) { return $false }
    foreach ($engine in 1,2) {
        foreach ($suffix in 'health_pct','prop_health_pct','generator_health_pct') {
            if ($r."engine${engine}_$suffix" -ne 100) { return $false }
        }
        foreach ($suffix in 'failed','custom_failure','fire','pump_failure','failure_owned',
                            'carb_ice_pct','plug_fouling_pct','fault_bits','generator_failure',
                            'generator_regulator_failure','generator_relay_tripped','overheat_count') {
            if ($r."engine${engine}_$suffix" -ne 0) { return $false }
        }
    }
    return $true
}

function Assert-UnownedNativeFailureBaseline {
    param($Snapshot, [string]$ExpectedTitle)
    Assert-PumpTestLocation $Snapshot $ExpectedTitle
    Assert-OverhaulBaseline $Snapshot
}

function Assert-UnownedNativeRecovery {
    param($Snapshot, $Journal, [int]$SimProcessId, [string]$SimStartUtc)
    if ($Journal.version -ne 1 -or $Journal.scenario -ne 'unowned-native-failure' -or
        $Journal.engine -notin 1,2 -or $Journal.originalNativeFailure -ne 0 -or
        $Journal.testFailureConfirmed -isnot [bool] -or -not $Journal.testFailureConfirmed -or
        $SimProcessId -le 0 -or [string]::IsNullOrWhiteSpace($SimStartUtc) -or
        $Journal.simProcessId -ne $SimProcessId -or $Journal.simStartUtc -ne $SimStartUtc) {
        throw 'The journal does not record a confirmed test failure in this simulator session.'
    }
    Assert-PumpTestLocation $Snapshot $Journal.aircraftTitle
    $r = $Snapshot.readings
    if ($r.parking_brake_indicator -ne 1 -or $r.overhaul_engine_command -ne 0) {
        throw 'Recovery requires the parking-brake indicator set and no pending overhaul.'
    }
    foreach ($engine in 1,2) {
        foreach ($suffix in 'custom_failure','fire','pump_failure','failure_owned',
                            'boost_switch','native_boost_on','custom_boost_on') {
            if ($r."engine${engine}_$suffix" -ne 0) {
                throw "Engine $engine has active $suffix; recovery requires manual investigation."
            }
        }
        $expectedFailure = [int]($engine -eq $Journal.engine)
        if ($r."engine${engine}_failed" -ne $expectedFailure) {
            throw "Engine $engine native-failure state does not match the confirmed test."
        }
    }
}
