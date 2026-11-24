$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\StarterEnergizeAutomation.ps1')

$script:ship = $false
$script:selector = 1
$script:ignition = 0
$script:events = [System.Collections.Generic.List[string]]::new()
function Read-MockPair([bool]$ship, [int]$selector) {
    if ($script:ship -ne $ship) { throw 'Unexpected SHIP state.' }
    $snapshot = [pscustomobject]@{ readings = [pscustomobject]@{
        ship_battery_master = [int]$script:ship; master_ignition = $script:ignition
        starter_energize_selector = $script:selector; starter_mesh_selector = 1
        engine1_starter_active = 0; engine2_starter_active = 0
        engine1_starter_switch = 0; engine2_starter_switch = 0
        engine1_starter_spin_counter = 0; engine2_starter_spin_counter = 0
        ship_battery_load_amps = $(if ($script:selector -eq 1) { 35 } else { 40 })
    }}
    @($snapshot, $snapshot)
}
$result = Invoke-StarterEnergizeAutomation 2 { Read-MockPair $false 1 } `
    { param($selector) Read-MockPair $true $selector } `
    { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
    { param($value) $script:events.Add("selector:$value"); $script:selector = $value } {}
if (($script:events -join ',') -ne 'ship:True,selector:2,selector:1,ship:False' -or
    $result.baseline[1].readings.ship_battery_load_amps -ne 35 -or
    $result.energized[1].readings.ship_battery_load_amps -ne 40 -or $script:ship -or $script:selector -ne 1) {
    throw 'Expected one bounded energizer cycle with measured current and SHIP shutdown.'
}

$script:ship = $false
$script:selector = 1
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-StarterEnergizeAutomation 1 { Read-MockPair $false 1 } `
        { param($selector) Read-MockPair $true $selector } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { param($value) $script:events.Add("selector:$value") } {}
} catch { $rejected = $true }
if (-not $rejected -or ($script:events -join ',') -ne 'ship:True,selector:0') {
    throw 'Unknown energizer outcome must stop without an event retry or unverified shutdown.'
}

$script:ship = $false
$script:selector = 1
$script:ignition = 1
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-StarterEnergizeAutomation 1 { Read-MockPair $false 1 } `
        { param($selector) Read-MockPair $true $selector } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { param($value) $script:events.Add("selector:$value"); $script:selector = $value } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 0) {
    throw 'Ignition-on initial state must be rejected before selecting SHIP.'
}

$script:ignition = 0
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-StarterEnergizeAutomation 2 { Read-MockPair $false 1 } `
        { param($selector) Read-MockPair $true $selector } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { param($value) $script:events.Add("selector:$value"); $script:selector = $value; $script:ignition = 1 } {}
} catch { $rejected = $true }
if (-not $rejected -or ($script:events -join ',') -ne 'ship:True,selector:2') {
    throw 'Ignition changing during energize must stop without an unverified follow-up event.'
}

$script:ship = $false
$script:selector = 1
$script:ignition = 0
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-StarterEnergizeAutomation 2 {
        $pair = @(Read-MockPair $false 1)
        $pair[1].readings.PSObject.Properties.Remove('master_ignition')
        $pair
    } { param($selector) Read-MockPair $true $selector } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { param($value) $script:events.Add("selector:$value"); $script:selector = $value } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 0) {
    throw 'Missing ignition telemetry must be rejected before selecting SHIP.'
}
'PASS: energizer-only automation measures current and stops without retries on uncertainty.'
