function Assert-MainFuelSelectorBefore {
    param($Samples, [ValidateSet(1,2)][int]$Engine)
    $selector = if ($Engine -eq 1) { 'fuel_selector_left' } else { 'fuel_selector_right' }
    $quantity = if ($Engine -eq 1) { 'fuel_left_main_gallons' } else { 'fuel_right_main_gallons' }
    $expected = if ($Engine -eq 1) { 2 } else { 3 }
    $native = "engine${Engine}_native_fuel_selector"
    foreach ($sample in $Samples) {
        $r = $sample.readings
        foreach ($name in @($selector,$native,$quantity,'master_ignition_control')) {
            $p = $r.PSObject.Properties[$name]
            if (-not $p -or $null -eq $p.Value -or $p.Value -isnot [ValueType] -or $p.Value -is [bool] -or
                [double]::IsNaN([double]$p.Value) -or [double]::IsInfinity([double]$p.Value)) {
                throw "Missing or invalid telemetry: $name."
            }
        }
        if ($r.$selector -ne $expected -or $r.$native -ne 0 -or
            $r.$quantity -le 0 -or $r.master_ignition_control -ne 0) {
            throw "Expected engine $Engine cockpit selector on its main tank, native selector OFF, fuel present and ignition control off."
        }
    }
}

function Invoke-MainFuelSelectorTest {
    param([ValidateSet(1,2)][int]$Engine, [scriptblock]$ReadStopped, [scriptblock]$SetMain, [scriptblock]$CheckMessages,
        [scriptblock]$Settle, [scriptblock]$WriteRecord)
    $initial = @(& $ReadStopped)
    & $WriteRecord 'before' $initial
    Assert-MainFuelSelectorBefore $initial $Engine
    & $CheckMessages
    & $WriteRecord 'selector_event_attempt' $(if ($Engine -eq 1) { 19 } else { 20 })
    & $SetMain
    & $Settle
    $final = @(& $ReadStopped)
    & $WriteRecord 'after' $final
    & $CheckMessages
    Assert-StartMainFuelRouting $final[0] $final[1] $Engine
    $selector = if ($Engine -eq 1) { 'fuel_selector_left' } else { 'fuel_selector_right' }
    $expected = if ($Engine -eq 1) { 2 } else { 3 }
    foreach ($sample in $final) {
        $control = $sample.readings.PSObject.Properties['master_ignition_control']
        if ($sample.readings.$selector -ne $expected -or -not $control -or
            $null -eq $control.Value -or $control.Value -isnot [ValueType] -or
            $control.Value -is [bool] -or $control.Value -ne 0) {
            throw 'Unexpected cockpit selector or ignition control after selector event.'
        }
    }
    [pscustomobject]@{ initial = $initial; final = $final }
}
