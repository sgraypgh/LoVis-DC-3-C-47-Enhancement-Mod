function Invoke-LandingLightAutomation {
    param([scriptblock]$ReadPair, [scriptblock]$SetLight, [scriptblock]$CheckMessages,
        [scriptblock]$Settle = {}, [scriptblock]$SetStage = {})

    $observed = @{}
    foreach ($step in @(@{ On = $true; Expected = 1 }, @{ On = $false; Expected = 0 })) {
        $name = if ($step.On) { 'light_on' } else { 'light_off' }
        & $SetStage "${name}_before_read"
        $before = @(& $ReadPair)
        $expectedBefore = 1 - $step.Expected
        if ($before.Count -ne 2 -or $before[0].readings.landing_light1_switch -ne $expectedBefore -or
            $before[0].readings.landing_light2_switch -ne $expectedBefore -or
            $before[1].readings.landing_light1_switch -ne $expectedBefore -or
            $before[1].readings.landing_light2_switch -ne $expectedBefore) {
            throw 'Landing-light state changed unexpectedly before the next event.'
        }
        & $SetStage "${name}_event"
        & $CheckMessages
        & $SetLight $step.On
        & $Settle
        & $SetStage "${name}_after_read"
        $after = @(& $ReadPair)
        & $CheckMessages
        if ($after.Count -ne 2 -or $after[0].readings.landing_light1_switch -ne $step.Expected -or
            $after[0].readings.landing_light2_switch -ne $step.Expected -or
            $after[1].readings.landing_light1_switch -ne $step.Expected -or
            $after[1].readings.landing_light2_switch -ne $step.Expected) {
            throw 'Landing-light event outcome is unknown or not stable; no event will be retried.'
        }
        if ($step.On) { $observed.on = $after }
        else { $observed.off = $after }
    }
    return [pscustomobject]$observed
}
