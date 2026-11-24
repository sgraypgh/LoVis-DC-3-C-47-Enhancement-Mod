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
