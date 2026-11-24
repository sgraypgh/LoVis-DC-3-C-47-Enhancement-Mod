function Assert-BoostPumpPair {
    param($Samples, [int]$Ship, [int]$Engine, [int]$Expected, [int]$Selector = 1)
    Assert-EnergizerPair $Samples $Ship $Selector
    foreach ($sample in $Samples) {
        foreach ($index in 1,2) {
            $expectedState = if ($index -eq $Engine) { $Expected } else { 0 }
            foreach ($suffix in 'boost_switch','native_boost_on') {
                $field = "engine${index}_$suffix"
                $property = $sample.readings.PSObject.Properties[$field]
                if (-not $property -or $null -eq $property.Value -or
                    $property.Value -isnot [ValueType] -or $property.Value -is [bool] -or
                    $property.Value -ne $expectedState) {
                    throw "Fuel pump $index $suffix does not match the expected state."
                }
            }
        }
    }
}

function Invoke-BoostPumpAutomation {
    param([ValidateSet(1,2)][int]$Engine, [scriptblock]$ReadStopped, [scriptblock]$ReadShip,
        [scriptblock]$SetShip, [scriptblock]$TogglePump, [scriptblock]$CheckMessages,
        [scriptblock]$Settle = {}, [scriptblock]$SetStage = {},
        [scriptblock]$SetSelector = {}, [bool]$IncludeEnergizer = $false)

    & $SetStage 'initial_read'
    $initial = @(& $ReadStopped)
    Assert-BoostPumpPair $initial 0 $Engine 0
    & $SetStage 'ship_on_event'
    & $CheckMessages
    & $SetShip $true
    & $Settle
    & $SetStage 'ship_baseline_read'
    $baseline = @(& $ReadShip 1)
    Assert-BoostPumpPair $baseline 1 $Engine 0
    & $SetStage 'pump_on_event'
    & $CheckMessages
    & $TogglePump
    & $Settle
    & $SetStage 'pump_on_read'
    $pumpOn = @(& $ReadShip 1)
    & $CheckMessages
    Assert-BoostPumpPair $pumpOn 1 $Engine 1
    $energized = $null
    if ($IncludeEnergizer) {
        $selector = if ($Engine -eq 1) { 0 } else { 2 }
        & $SetStage 'energize_event'
        & $CheckMessages
        & $SetSelector $selector
        & $Settle
        & $SetStage 'energized_read'
        $energized = @(& $ReadShip $selector)
        & $CheckMessages
        Assert-BoostPumpPair $energized 1 $Engine 1 $selector
        & $SetStage 'neutral_event'
        & $CheckMessages
        & $SetSelector 1
        & $Settle
        & $SetStage 'neutral_read'
        $neutral = @(& $ReadShip 1)
        & $CheckMessages
        Assert-BoostPumpPair $neutral 1 $Engine 1
    }
    & $SetStage 'pump_off_event'
    & $CheckMessages
    & $TogglePump
    & $Settle
    & $SetStage 'pump_off_read'
    $pumpOff = @(& $ReadShip 1)
    & $CheckMessages
    Assert-BoostPumpPair $pumpOff 1 $Engine 0
    & $SetStage 'ship_off_event'
    & $CheckMessages
    & $SetShip $false
    & $Settle
    & $SetStage 'final_read'
    $final = @(& $ReadStopped)
    & $CheckMessages
    Assert-BoostPumpPair $final 0 $Engine 0
    [pscustomobject]@{ initial = $initial; baseline = $baseline; pumpOn = $pumpOn; energized = $energized;
        pumpOff = $pumpOff; final = $final }
}
