function Invoke-ShipLightAutomation {
    param([scriptblock]$ReadStopped, [scriptblock]$ReadShip, [scriptblock]$SetShip,
        [scriptblock]$SetLight, [scriptblock]$CheckMessages, [scriptblock]$Settle = {},
        [scriptblock]$SetStage = {})

    & $SetStage 'initial_read'
    $initial = @(& $ReadStopped)
    if ($initial.Count -ne 2 -or $initial[0].readings.landing_light1_switch -ne 0 -or
        $initial[0].readings.landing_light2_switch -ne 0 -or
        $initial[1].readings.landing_light1_switch -ne 0 -or $initial[1].readings.landing_light2_switch -ne 0) {
        throw 'Both landing-light switches must initially be off.'
    }
    & $SetStage 'ship_on_event'
    & $CheckMessages
    & $SetShip $true
    & $Settle
    & $SetStage 'ship_baseline_read'
    $baseline = @(& $ReadShip)
    & $CheckMessages
    if ($baseline.Count -ne 2 -or $baseline[0].readings.landing_light1_switch -ne 0 -or
        $baseline[0].readings.landing_light2_switch -ne 0 -or
        $baseline[1].readings.landing_light1_switch -ne 0 -or $baseline[1].readings.landing_light2_switch -ne 0) {
        throw 'Landing-light baseline changed after selecting SHIP.'
    }
    $light = Invoke-LandingLightAutomation $ReadShip $SetLight $CheckMessages $Settle $SetStage
    & $SetStage 'before_ship_off_read'
    $beforeOff = @(& $ReadShip)
    if ($beforeOff.Count -ne 2 -or $beforeOff[0].readings.landing_light1_switch -ne 0 -or
        $beforeOff[0].readings.landing_light2_switch -ne 0 -or
        $beforeOff[1].readings.landing_light1_switch -ne 0 -or $beforeOff[1].readings.landing_light2_switch -ne 0) {
        throw 'Both landing-light switches must be off before turning SHIP off.'
    }
    & $SetStage 'ship_off_event'
    & $CheckMessages
    & $SetShip $false
    & $Settle
    & $SetStage 'final_read'
    $final = @(& $ReadStopped)
    & $CheckMessages
    if ($final.Count -ne 2 -or $final[0].readings.landing_light1_switch -ne 0 -or
        $final[0].readings.landing_light2_switch -ne 0 -or
        $final[1].readings.landing_light1_switch -ne 0 -or $final[1].readings.landing_light2_switch -ne 0) {
        throw 'Landing-light switches are not verified off after SHIP shutdown.'
    }
    [pscustomobject]@{ initial = $initial; baseline = $baseline; lightsOn = $light.on;
        lightsOff = $light.off; final = $final }
}
