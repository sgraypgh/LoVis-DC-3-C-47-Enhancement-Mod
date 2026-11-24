$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\LandingLightAutomation.ps1')

function New-LightPair($Value) {
    @([pscustomobject]@{ readings = [pscustomobject]@{ landing_light1_switch = $Value; landing_light2_switch = $Value } },
      [pscustomobject]@{ readings = [pscustomobject]@{ landing_light1_switch = $Value; landing_light2_switch = $Value } })
}

$script:state = 0
$script:events = [System.Collections.Generic.List[bool]]::new()
$null = Invoke-LandingLightAutomation { New-LightPair $script:state } {
    param($on) $script:events.Add($on); $script:state = [int]$on
} {}
if ($script:events.Count -ne 2 -or -not $script:events[0] -or $script:events[1] -or $script:state -ne 0) {
    throw 'Expected exactly one ON and one OFF event.'
}

$script:state = 0
$script:events.Clear()
$rejected = $false
try {
    Invoke-LandingLightAutomation { New-LightPair $script:state } {
        param($on) $script:events.Add($on)
    } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 1 -or -not $script:events[0]) {
    throw 'Unknown ON outcome must stop without an OFF or retry.'
}

$script:events.Clear()
$script:state = 1
$rejected = $false
try {
    Invoke-LandingLightAutomation { New-LightPair $script:state } {
        param($on) $script:events.Add($on)
    } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 0) {
    throw 'Unexpected initial state must stop without an event.'
}

$script:events.Clear()
$rejected = $false
try {
    Invoke-LandingLightAutomation {
        $pair = @(New-LightPair 0)
        $pair[1].readings.landing_light2_switch = 1
        $pair
    } { param($on) $script:events.Add($on) } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 0) {
    throw 'A mixed or changing switch pair must stop without an event.'
}

$script:state = 0
$script:events.Clear()
$rejected = $false
try {
    Invoke-LandingLightAutomation { New-LightPair $script:state } {
        param($on)
        $script:events.Add($on)
        if ($on) { $script:state = 1 }
    } {}
} catch { $rejected = $true }
if (-not $rejected -or $script:events.Count -ne 2 -or
    -not $script:events[0] -or $script:events[1]) {
    throw 'Unknown OFF outcome must stop without retrying either event.'
}
'PASS: landing-light automation runs one ON/OFF sequence and stops on uncertainty.'
