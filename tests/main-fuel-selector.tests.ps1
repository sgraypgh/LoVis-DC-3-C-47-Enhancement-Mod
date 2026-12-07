$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\ElectricalPreflightGuards.ps1')
. (Join-Path $PSScriptRoot '..\tools\MainFuelSelectorTest.ps1')

function New-Pair([int]$Native) {
    foreach ($i in 1,2) {
        [pscustomobject]@{ readings = [pscustomobject]@{
            fuel_selector_right = 3; engine2_native_fuel_selector = $Native
            fuel_selector_left = 2; engine1_native_fuel_selector = $Native
            fuel_left_main_gallons = 101; fuel_right_main_gallons = 101
            engine1_fuel_available = 1; engine2_fuel_available = 1
            engine1_fuel_valve = 1; engine2_fuel_valve = 1
            master_ignition_control = 0
        } }
    }
}
$script:initial = @(New-Pair 0)
$script:final = @(New-Pair 20)
$script:reads = 0
$script:sent = 0
$script:stages = @()
$read = { $script:reads++; if ($script:reads -eq 1) { $script:initial } else { $script:final } }
$send = { $script:sent++ }
$trace = { param($stage,$data) $script:stages += $stage }
$result = Invoke-MainFuelSelectorTest 2 $read $send {} {} $trace
if ($script:sent -ne 1 -or $result.final[1].readings.engine2_native_fuel_selector -ne 20 -or
    ($script:stages -join ',') -ne 'before,selector_event_attempt,after') {
    throw 'Selector test did not issue exactly one event with ordered trace.'
}
foreach ($case in 'unsafeBefore','traceFail','eventUnknown','badAfter','ignitionAfter') {
    $script:initial = @(New-Pair 0); $script:final = @(New-Pair 20)
    $script:reads = 0; $script:sent = 0; $script:stages = @()
    $send = { $script:sent++ }
    $write = $trace
    switch ($case) {
        'unsafeBefore' { $script:initial[1].readings.engine2_native_fuel_selector = 20 }
        'traceFail' { $write = { param($stage,$data) throw 'trace failed' } }
        'eventUnknown' { $send = { $script:sent++; throw 'unknown event outcome' } }
        'badAfter' { $script:final[1].readings.engine2_native_fuel_selector = 0 }
        'ignitionAfter' { $script:final[1].readings.master_ignition_control = 1 }
    }
    $rejected = $false
    try { Invoke-MainFuelSelectorTest 2 $read $send {} {} $write | Out-Null } catch { $rejected = $true }
    $expected = if ($case -in 'unsafeBefore','traceFail') { 0 } else { 1 }
    if (-not $rejected -or $script:sent -ne $expected) { throw "Incorrect stop behavior for $case." }
}
$script:initial = @(New-Pair 0); $script:final = @(New-Pair 20)
$script:reads = 0; $script:sent = 0
$trace = New-Object System.IO.MemoryStream
try {
    $writeRecord = { param($stage,$data) $trace.WriteByte(1) }
    Invoke-MainFuelSelectorTest 2 $read { $script:sent++ } {} {} $writeRecord | Out-Null
    if ($trace.Length -ne 3 -or $script:sent -ne 1) { throw 'Trace stream was not used for all stages.' }
} finally { $trace.Dispose() }
$script:initial = @(New-Pair 0); $script:final = @(New-Pair 19)
$script:reads = 0; $script:sent = 0; $script:stages = @(); $script:eventData = $null
$trace = { param($stage,$data) $script:stages += $stage; if ($stage -eq 'selector_event_attempt') { $script:eventData = $data } }
Invoke-MainFuelSelectorTest 1 $read { $script:sent++ } {} {} $trace | Out-Null
if ($script:sent -ne 1 -or $script:eventData -ne 19 -or ($script:stages -join ',') -ne 'before,selector_event_attempt,after') {
    throw 'Left selector test did not issue exactly one event with ordered trace.'
}
'PASS: main fuel selector test sends once and stops on uncertain or unsafe state.'

$tokens = $null; $parseErrors = $null
$runner = [System.Management.Automation.Language.Parser]::ParseFile(
    (Join-Path $PSScriptRoot '..\tools\Test-MsfsFuelSystem.ps1'), [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw 'Fuel routing runner did not parse.' }
foreach ($name in 'Get-Reading','Assert-RoutingStage','Get-IndicatedFuelPressure') {
    $definition = $runner.FindAll({
        param($node)
        $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name
    }, $true)
    if (@($definition).Count -ne 1) { throw "Expected one $name definition." }
    Invoke-Expression $definition[0].Extent.Text
}
function Assert-FuelStationary($Samples, [bool]$CartOn) {
    if (-not $CartOn) { throw 'Routing checks must require CART.' }
}
foreach ($engine in 1,2) {
    foreach ($case in @(
        @{ position = 1; native = 6 },
        @{ position = 2; native = 19 },
        @{ position = 3; native = 20 },
        @{ position = 4; native = 7 }
    )) {
        $r = @{
            fuel_selector_left = 0; fuel_selector_right = 0
            fuel_left_main_gallons = 101; fuel_right_main_gallons = 102
            fuel_center_gallons = 100; fuel_center2_gallons = 103
        }
        foreach ($index in 1,2) {
            $r["engine${index}_native_fuel_selector"] = 0
            $r["engine${index}_fuel_available"] = 0
            foreach ($suffix in 'boost_switch','native_boost_on','custom_boost_on') {
                $r["engine${index}_$suffix"] = 0
            }
        }
        $selector = if ($engine -eq 1) { 'fuel_selector_left' } else { 'fuel_selector_right' }
        $r[$selector] = $case.position
        $r["engine${engine}_native_fuel_selector"] = $case.native
        $r["engine${engine}_fuel_available"] = 1
        $pair = @([pscustomobject]@{ readings = [pscustomobject]$r })
        Assert-RoutingStage $pair $engine $case.position
        $tank = @{ 1='fuel_center_gallons'; 2='fuel_left_main_gallons';
            3='fuel_right_main_gallons'; 4='fuel_center2_gallons' }[$case.position]
        foreach ($invalid in 0,[double]::NaN,[double]::PositiveInfinity) {
            $r[$tank] = $invalid
            $rejected = $false
            try { Assert-RoutingStage @([pscustomobject]@{ readings = [pscustomobject]$r }) $engine $case.position }
            catch { $rejected = $true }
            if (-not $rejected) { throw "Routing check accepted invalid source fuel for engine $engine." }
        }
    }
}
'PASS: routing checks use selector, native availability and named tank quantity without engine-indexed selected quantity.'

foreach ($engine in 1,2) {
    foreach ($case in @(
        @{ available = 0; combustion = 0; raw = 0; expected = 0 },
        @{ available = 0; combustion = 1; raw = 15.5; expected = 15.5 },
        @{ available = 1; combustion = 0; raw = 0; expected = 14.5 },
        @{ available = 1; combustion = 1; raw = 15.5; expected = 18 }
    )) {
        $r = @{
            maintenance_ready = 2
            calculated_bus_volts = 29.62
        }
        $r["engine${engine}_fuel_pressure_gauge"] = $case.raw
        $r["engine${engine}_native_boost_on"] = 1
        $r["engine${engine}_fuel_pump_line_connected"] = 1
        $r["engine${engine}_native_fuel_selector"] = 7
        $r["engine${engine}_fuel_available"] = $case.available
        $r["engine${engine}_combustion"] = $case.combustion
        $actual = Get-IndicatedFuelPressure ([pscustomobject]$r) $engine
        if ([Math]::Abs($actual - $case.expected) -gt 0.0001) {
            throw "Engine $engine modeled pressure $actual did not match $($case.expected) PSI."
        }
    }
}
'PASS: boost-pressure estimate uses native engine fuel availability.'
