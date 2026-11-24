$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\LandingLightAutomation.ps1')
. (Join-Path $PSScriptRoot '..\tools\ShipLightAutomation.ps1')

$script:ship = $false
$script:lights = $false
$script:events = [System.Collections.Generic.List[string]]::new()
function Read-MockPair([bool]$ExpectedShip) {
    if ($script:ship -ne $ExpectedShip) { throw 'SHIP state mismatch.' }
    $current = if ($script:lights) { 47 } elseif ($script:ship) { 35 } else { 0 }
    $snapshot = [pscustomobject]@{ readings = [pscustomobject]@{
        landing_light1_switch = [int]$script:lights; landing_light2_switch = [int]$script:lights
        ship_battery_load_amps = $current
    }}
    @($snapshot, $snapshot)
}
$result = Invoke-ShipLightAutomation { Read-MockPair $false } { Read-MockPair $true } `
    { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
    { param($on) $script:events.Add("light:$on"); $script:lights = $on } {}
if (($script:events -join ',') -ne 'ship:True,light:True,light:False,ship:False' -or
    $result.baseline[1].readings.ship_battery_load_amps -ne 35 -or
    $result.lightsOn[1].readings.ship_battery_load_amps -ne 47 -or $script:ship -or $script:lights) {
    throw 'SHIP sequence did not measure and restore the expected states.'
}

$script:ship = $false
$script:lights = $false
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-ShipLightAutomation { Read-MockPair $false } { Read-MockPair $true } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { param($on) $script:events.Add("light:$on") } {}
} catch { $rejected = $true }
if (-not $rejected -or ($script:events -join ',') -ne 'ship:True,light:True' -or -not $script:ship) {
    throw 'Unknown light outcome must stop without a retry or unverified shutdown.'
}

$script:ship = $false
$script:lights = $false
$script:shutdownSettled = $true
$script:events.Clear()
$result = Invoke-ShipLightAutomation {
    if (-not $script:shutdownSettled) { throw 'Main bus has not settled.' }
    Read-MockPair $false
} { Read-MockPair $true } `
    { param($on) $script:events.Add("ship:$on"); $script:ship = $on; if (-not $on) { $script:shutdownSettled = $false } } `
    { param($on) $script:events.Add("light:$on"); $script:lights = $on } {} `
    { $script:events.Add('settle'); $script:shutdownSettled = $true }
if (($script:events -join ',') -ne 'ship:True,settle,light:True,settle,light:False,settle,ship:False,settle' -or
    -not $script:shutdownSettled -or $result.final[1].readings.ship_battery_load_amps -ne 0) {
    throw 'Each event must settle before readback, including a transient shutdown.'
}

$script:ship = $false
$script:lights = $false
$script:shutdownSettled = $true
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-ShipLightAutomation {
        if (-not $script:shutdownSettled) { throw 'Main bus has not settled.' }
        Read-MockPair $false
    } { Read-MockPair $true } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on; if (-not $on) { $script:shutdownSettled = $false } } `
        { param($on) $script:events.Add("light:$on"); $script:lights = $on } {} {}
} catch { $rejected = $_.Exception.Message -eq 'Main bus has not settled.' }
if (-not $rejected -or ($script:events -join ',') -ne 'ship:True,light:True,light:False,ship:False') {
    throw 'Unsettled shutdown must stop without retrying an event.'
}

$script:ship = $false
$script:lights = $false
$script:events.Clear()
$script:stages = [System.Collections.Generic.List[string]]::new()
$null = Invoke-ShipLightAutomation { Read-MockPair $false } { Read-MockPair $true } `
    { param($on) $script:ship = $on } { param($on) $script:lights = $on } {} {} `
    { param($stage) $script:stages.Add($stage) }
$expectedStages = 'initial_read,ship_on_event,ship_baseline_read,light_on_before_read,light_on_event,light_on_after_read,light_off_before_read,light_off_event,light_off_after_read,before_ship_off_read,ship_off_event,final_read'
if (($script:stages -join ',') -ne $expectedStages) {
    throw 'The trace must identify every event and read stage in order.'
}

$script:ship = $false
$script:lights = $false
$script:stages.Clear()
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-ShipLightAutomation { Read-MockPair $false } { Read-MockPair $true } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { param($on) $script:events.Add("light:$on") } {} {} `
        { param($stage) $script:stages.Add($stage) }
} catch { $rejected = $true }
if (-not $rejected -or $script:stages[$script:stages.Count - 1] -ne 'light_on_after_read' -or
    ($script:events -join ',') -ne 'ship:True,light:True') {
    throw 'An uncertain light outcome must retain its exact stage and must not retry.'
}
'PASS: SHIP automation records current, restores states and stops on uncertainty.'
