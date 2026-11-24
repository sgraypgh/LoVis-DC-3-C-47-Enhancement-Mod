$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\StarterEnergizeAutomation.ps1')
. (Join-Path $PSScriptRoot '..\tools\BoostPumpAutomation.ps1')

$script:ship = $false
$script:pump = $false
$script:selector = 1
$script:events = [System.Collections.Generic.List[string]]::new()
function Read-MockPumpPair([bool]$ship) {
    if ($script:ship -ne $ship) { throw 'Unexpected SHIP state.' }
    $snapshot = [pscustomobject]@{ readings = [pscustomobject]@{
        ship_battery_master = [int]$script:ship; master_ignition = 0
        starter_energize_selector = $script:selector; starter_mesh_selector = 1
        engine1_starter_active = 0; engine2_starter_active = 0
        engine1_starter_switch = 0; engine2_starter_switch = 0
        engine1_starter_spin_counter = 0; engine2_starter_spin_counter = 0
        engine1_boost_switch = 0; engine1_native_boost_on = 0
        engine2_boost_switch = [int]$script:pump; engine2_native_boost_on = [int]$script:pump
        ship_battery_load_amps = $(if ($script:pump) { 38 } else { 35 })
    }}
    @($snapshot, $snapshot)
}
$result = Invoke-BoostPumpAutomation 2 { Read-MockPumpPair $false } { Read-MockPumpPair $true } `
    { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
    { $script:events.Add('pump:toggle'); $script:pump = -not $script:pump } {}
if (($script:events -join ',') -ne 'ship:True,pump:toggle,pump:toggle,ship:False' -or
    $result.baseline[1].readings.ship_battery_load_amps -ne 35 -or
    $result.pumpOn[1].readings.ship_battery_load_amps -ne 38 -or $script:ship -or $script:pump) {
    throw 'Expected a single guarded pump ON/OFF cycle and SHIP shutdown.'
}

$script:ship = $false
$script:pump = $false
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-BoostPumpAutomation 2 { Read-MockPumpPair $false } { Read-MockPumpPair $true } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { $script:events.Add('pump:toggle') } {}
} catch { $rejected = $true }
if (-not $rejected -or ($script:events -join ',') -ne 'ship:True,pump:toggle') {
    throw 'An unknown pump outcome must stop without another toggle or unverified shutdown.'
}

$script:ship = $false
$script:pump = $true
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-BoostPumpAutomation 2 { Read-MockPumpPair $false } { Read-MockPumpPair $true } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { $script:events.Add('pump:toggle'); $script:pump = -not $script:pump } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 0) {
    throw 'A pump initially on must be rejected before selecting SHIP.'
}

$script:ship = $false
$script:pump = $false
$script:selector = 1
$script:events.Clear()
$result = Invoke-BoostPumpAutomation 2 { Read-MockPumpPair $false } { Read-MockPumpPair $true } `
    { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
    { $script:events.Add('pump:toggle'); $script:pump = -not $script:pump } {} {} {} `
    { param($value) $script:events.Add("selector:$value"); $script:selector = $value } $true
if (($script:events -join ',') -ne 'ship:True,pump:toggle,selector:2,selector:1,pump:toggle,ship:False' -or
    $result.energized[1].readings.engine2_native_boost_on -ne 1 -or
    $result.energized[1].readings.starter_energize_selector -ne 2 -or
    $script:ship -or $script:pump -or $script:selector -ne 1) {
    throw 'Combined cycle must verify pump and energizer together before restoring controls.'
}

$script:ship = $false
$script:pump = $false
$script:selector = 1
$script:events.Clear()
$rejected = $false
try {
    $null = Invoke-BoostPumpAutomation 2 { Read-MockPumpPair $false } { Read-MockPumpPair $true } `
        { param($on) $script:events.Add("ship:$on"); $script:ship = $on } `
        { $script:events.Add('pump:toggle'); $script:pump = -not $script:pump } {} {} {} `
        { param($value) $script:events.Add("selector:$value") } $true
} catch { $rejected = $true }
if (-not $rejected -or ($script:events -join ',') -ne 'ship:True,pump:toggle,selector:2') {
    throw 'An unknown combined energizer outcome must stop without retry or unverified shutdown.'
}
'PASS: boost pump automation checks both switch and native pump readback without retrying toggles.'
