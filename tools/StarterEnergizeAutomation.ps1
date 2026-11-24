function Assert-EnergizerPair {
    param($Samples, [int]$Ship, [int]$Selector)
    if (@($Samples).Count -ne 2) { throw 'Expected two energizer telemetry snapshots.' }
    foreach ($sample in $Samples) {
        $r = $sample.readings
        $ignition = $r.PSObject.Properties['master_ignition']
        if (-not $ignition -or $null -eq $ignition.Value -or
            $ignition.Value -isnot [ValueType] -or $ignition.Value -is [bool]) {
            throw 'Missing or nonnumeric master ignition telemetry.'
        }
        if ($r.ship_battery_master -ne $Ship -or $r.master_ignition -ne 0 -or
            $r.starter_energize_selector -ne $Selector -or $r.starter_mesh_selector -ne 1 -or
            $r.engine1_starter_active -ne 0 -or $r.engine2_starter_active -ne 0 -or
            $r.engine1_starter_switch -ne 0 -or $r.engine2_starter_switch -ne 0 -or
            $r.engine1_starter_spin_counter -ne 0 -or $r.engine2_starter_spin_counter -ne 0) {
            throw 'Unexpected energizer, ignition or starter state; no event will be retried.'
        }
    }
}

function Invoke-StarterEnergizeAutomation {
    param([ValidateSet(1,2)][int]$Engine, [scriptblock]$ReadStopped, [scriptblock]$ReadShip,
        [scriptblock]$SetShip, [scriptblock]$SetSelector, [scriptblock]$CheckMessages,
        [scriptblock]$Settle = {}, [scriptblock]$SetStage = {})

    $selector = if ($Engine -eq 1) { 0 } else { 2 }
    & $SetStage 'initial_read'
    $initial = @(& $ReadStopped)
    Assert-EnergizerPair $initial 0 1
    & $SetStage 'ship_on_event'
    & $CheckMessages
    & $SetShip $true
    & $Settle
    & $SetStage 'ship_baseline_read'
    $baseline = @(& $ReadShip 1)
    Assert-EnergizerPair $baseline 1 1
    & $SetStage 'energize_event'
    & $CheckMessages
    & $SetSelector $selector
    & $Settle
    & $SetStage 'energized_read'
    $energized = @(& $ReadShip $selector)
    & $CheckMessages
    Assert-EnergizerPair $energized 1 $selector
    & $SetStage 'neutral_event'
    & $CheckMessages
    & $SetSelector 1
    & $Settle
    & $SetStage 'neutral_read'
    $neutral = @(& $ReadShip 1)
    & $CheckMessages
    Assert-EnergizerPair $neutral 1 1
    & $SetStage 'ship_off_event'
    & $CheckMessages
    & $SetShip $false
    & $Settle
    & $SetStage 'final_read'
    $final = @(& $ReadStopped)
    & $CheckMessages
    Assert-EnergizerPair $final 0 1
    [pscustomobject]@{ initial = $initial; baseline = $baseline; energized = $energized;
        neutral = $neutral; final = $final }
}
