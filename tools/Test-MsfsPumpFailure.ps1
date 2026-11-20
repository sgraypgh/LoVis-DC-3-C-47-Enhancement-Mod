[CmdletBinding(SupportsShouldProcess=$true, ConfirmImpact='High')]
param(
    [ValidateSet(1,2)]
    [int]$Engine = 1,

    [ValidateRange(3,30)]
    [int]$DurationSeconds = 10,

    [switch]$ObserveBoost,

    [switch]$ObserveUnpoweredBoost,

    [switch]$ObserveOverhaul,

    [ValidateRange(15,180)]
    [int]$BoostWaitSeconds = 120,

    [switch]$Run,

    [string]$RecoverFrom,

    [string]$SimConnectDllPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'PumpFailureTestGuards.ps1')

if ($Run -and $RecoverFrom) { throw 'Choose either -Run or -RecoverFrom, not both.' }
if (@($ObserveBoost, $ObserveUnpoweredBoost, $ObserveOverhaul | Where-Object { $_ }).Count -gt 1) {
    throw 'Choose only one observation mode.'
}
if (($ObserveBoost -or $ObserveUnpoweredBoost -or $ObserveOverhaul) -and $RecoverFrom) {
    throw 'Observation cannot be combined with recovery.'
}
$simulators = @(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue)
if ($simulators.Count -ne 1) { throw 'Expected exactly one running MSFS instance.' }
$sim = $simulators[0]
if (-not $SimConnectDllPath) {
    $clients = @($sim.Modules | Where-Object { $_.ModuleName -eq 'SimConnect.dll' })
    if ($clients.Count -ne 1) {
        throw 'Cannot find one loaded SimConnect client; specify -SimConnectDllPath.'
    }
    $SimConnectDllPath = $clients[0].FileName
}
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath

function Read-PumpSnapshot {
    $json = & (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -SimConnectDllPath $SimConnectDllPath
    return ($json | ConvertFrom-Json)
}

function Save-PumpJournal {
    param([string]$Path, $Journal)
    $json = $Journal | ConvertTo-Json -Depth 4
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes($json)
    $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    try {
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush($true)
    } finally {
        $stream.Dispose()
    }
}

function Wait-PumpState {
    param($Writer, [int]$TargetEngine, [int]$Value, [string]$Title)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 10) {
        $Writer.CheckMessages()
        $snapshot = Read-PumpSnapshot
        Assert-PumpTestLocation $snapshot $Title
        $r = $snapshot.readings
        if ($r."engine${TargetEngine}_pump_failure" -eq $Value -and
            $r."engine${TargetEngine}_failed" -eq $Value -and
            $r."engine${TargetEngine}_failure_owned" -eq $Value) {
            $Writer.CheckMessages()
            return $snapshot
        }
        Start-Sleep -Milliseconds 250
    }
    throw "Pump test state $Value was not verified within 10 seconds."
}

$initial = Read-PumpSnapshot
$title = $initial.aircraftTitle
Assert-PumpTestLocation $initial $title
Start-Sleep -Milliseconds 500
$current = Read-PumpSnapshot
Assert-PumpTestLocation $current $title
if ($current.readings.absolute_time_seconds -le $initial.readings.absolute_time_seconds) {
    throw 'Simulator time is not advancing; do not inject or recover test faults while paused.'
}
$initial = $current

if ($RecoverFrom) {
    $journalPath = (Resolve-Path -LiteralPath $RecoverFrom).ProviderPath
    $journal = Get-Content -LiteralPath $journalPath -Raw | ConvertFrom-Json
    if ($journal.version -ne 1 -or (Test-Path -LiteralPath "$journalPath.resolved") -or $journal.engine -notin 1,2 -or
        $journal.originalPumpFailure -ne 0 -or $journal.aircraftTitle -ne $title -or
        $journal.simProcessId -ne $sim.Id -or
        $journal.simStartUtc -ne $sim.StartTime.ToUniversalTime().ToString('o')) {
        throw 'Recovery journal does not match this running simulator and unresolved test.'
    }
    $Engine = [int]$journal.engine
} else {
    if ($ObserveBoost) { Assert-PoweredBoostBaseline $initial $Engine }
    elseif ($ObserveUnpoweredBoost) { Assert-UnpoweredBoostBaseline $initial $Engine }
    elseif ($ObserveOverhaul) { Assert-OverhaulBaseline $initial }
    else { Assert-PumpTestBaseline $initial $Engine }
    if (-not $Run) {
        Write-Output "PRECHECK ONLY: Classic, stopped on the ramp, engine $Engine pump baseline clear. No variable was written."
        return
    }
}

$target = "engine $Engine pump failure in $title"
$action = if ($RecoverFrom) { 'Clear the unresolved test pump failure' } else { 'Temporarily write the test failure and restore its original value' }
if (-not $PSCmdlet.ShouldProcess($target, $action)) {
    Write-Output 'No variable was written.'
    return
}
if ($Run) {
    throw 'Pump-failure injection is disabled after the authorized test. Obtain explicit approval before enabling another injection.'
}

if (-not ('Lovis.MsfsPumpFailureWriter' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsPumpFailureWriter.cs')
}
$mutex = New-Object Threading.Mutex -ArgumentList $false,'Local\LoVisDC3PumpFailureTest'
$acquired = $false
try {
    try {
        $acquired = $mutex.WaitOne(0)
    } catch [Threading.AbandonedMutexException] {
        $acquired = $true
        throw 'A prior pump test was interrupted. Inspect and resolve its recovery journal before continuing.'
    }
    if (-not $acquired) { throw 'Another LoVis pump test or recovery is already running.' }
    $directory = Join-Path $env:LOCALAPPDATA 'LoVis-DC3-Test-Recovery'
    if (-not $RecoverFrom -and (Test-Path -LiteralPath $directory)) {
        foreach ($previous in Get-ChildItem -LiteralPath $directory -Filter 'pump-test-*.json' -File) {
            if (-not (Test-Path -LiteralPath "$($previous.FullName).resolved")) {
                throw "A prior test is unresolved: $($previous.FullName). Investigate it before starting another test."
            }
        }
    }
    $writer = New-Object Lovis.MsfsPumpFailureWriter -ArgumentList $SimConnectDllPath,$Engine
    try {
        if (-not $RecoverFrom) {
            $current = Read-PumpSnapshot
            Assert-PumpTestLocation $current $title
            if ($ObserveBoost) { Assert-PoweredBoostBaseline $current $Engine }
            elseif ($ObserveUnpoweredBoost) { Assert-UnpoweredBoostBaseline $current $Engine }
            elseif ($ObserveOverhaul) { Assert-OverhaulBaseline $current }
            else { Assert-PumpTestBaseline $current $Engine }
            $null = New-Item -ItemType Directory -Path $directory -Force
            $journalPath = Join-Path $directory ("pump-test-{0}.json" -f [Guid]::NewGuid().ToString('N'))
            $journal = [pscustomobject]@{
                version = 1
                aircraftTitle = $title
                simProcessId = $sim.Id
                simStartUtc = $sim.StartTime.ToUniversalTime().ToString('o')
                engine = $Engine
                originalPumpFailure = 0
                observeBoost = [bool]$ObserveBoost
                observeUnpoweredBoost = [bool]$ObserveUnpoweredBoost
                observeOverhaul = [bool]$ObserveOverhaul
                createdUtc = [DateTime]::UtcNow.ToString('o')
            }
            Save-PumpJournal $journalPath $journal
            Write-Output "RECOVERY JOURNAL: $journalPath"
            Write-Output "Injecting simulated engine $Engine pump failure."
            $testError = $null
            try {
                $writer.Set($true)
                $null = Wait-PumpState $writer $Engine 1 $title
                Write-Output "Observed engine $Engine pump flag and LoVis-owned native failure."
                if ($ObserveBoost) {
                    Write-Output "READY: turn engine $Engine electric boost pump ON within $BoostWaitSeconds seconds."
                    $deadline = [Diagnostics.Stopwatch]::StartNew()
                    $firstBypassTime = $null
                    $bypassVerified = $false
                    while ($deadline.Elapsed.TotalSeconds -lt $BoostWaitSeconds) {
                        Start-Sleep -Milliseconds 500
                        $writer.CheckMessages()
                        $check = Read-PumpSnapshot
                        Assert-PumpTestLocation $check $title
                        if (Test-PoweredBoostBypass $check $Engine) {
                            if ($null -eq $firstBypassTime) {
                                $firstBypassTime = $check.readings.absolute_time_seconds
                            } elseif ($check.readings.absolute_time_seconds - $firstBypassTime -ge 1) {
                                $bypassVerified = $true
                                break
                            }
                        } else {
                            $firstBypassTime = $null
                        }
                    }
                    if (-not $bypassVerified) {
                        throw 'Powered boost bypass was not verified before timeout.'
                    }
                    Write-Output "Verified powered boost bypass: pump flag remains set while native failure and ownership are clear."
                } elseif ($ObserveUnpoweredBoost) {
                    $deadline = [Diagnostics.Stopwatch]::StartNew()
                    $firstTime = $null
                    $lastTime = $null
                    while ($deadline.Elapsed.TotalSeconds -lt $DurationSeconds) {
                        Start-Sleep -Milliseconds 500
                        $writer.CheckMessages()
                        $check = Read-PumpSnapshot
                        Assert-PumpTestLocation $check $title
                        Assert-UnpoweredBoostFailure $check $Engine
                        if ($null -eq $firstTime) { $firstTime = $check.readings.absolute_time_seconds }
                        $lastTime = $check.readings.absolute_time_seconds
                    }
                    if ($null -eq $lastTime -or $lastTime - $firstTime -lt 1) {
                        throw 'Unpowered boost state was not observed over advancing simulator time.'
                    }
                    Write-Output 'Verified unpowered boost: the switch stayed on and the owned native failure remained active.'
                } elseif ($ObserveOverhaul) {
                    Write-Output "READY: select OVERHAUL ENGINES within $BoostWaitSeconds seconds."
                    $deadline = [Diagnostics.Stopwatch]::StartNew()
                    $firstResetTime = $null
                    $resetVerified = $false
                    while ($deadline.Elapsed.TotalSeconds -lt $BoostWaitSeconds) {
                        Start-Sleep -Milliseconds 500
                        $writer.CheckMessages()
                        $check = Read-PumpSnapshot
                        Assert-PumpTestLocation $check $title
                        if ($check.readings.parking_brake_indicator -ne 1) {
                            throw 'Parking-brake indicator changed during overhaul test.'
                        }
                        if (Test-EngineOverhaulReset $check) {
                            if ($null -eq $firstResetTime) {
                                $firstResetTime = $check.readings.absolute_time_seconds
                            } elseif ($check.readings.absolute_time_seconds - $firstResetTime -ge 1) {
                                $resetVerified = $true
                                break
                            }
                        } else {
                            $firstResetTime = $null
                        }
                    }
                    if (-not $resetVerified) { throw 'Engine overhaul reset was not verified before timeout.' }
                    Write-Output 'Verified overhaul: both engines, propellers and generators reset; checked faults and ownership are clear.'
                } else {
                    $deadline = [Diagnostics.Stopwatch]::StartNew()
                    while ($deadline.Elapsed.TotalSeconds -lt $DurationSeconds) {
                        Start-Sleep -Milliseconds 500
                        $writer.CheckMessages()
                        $check = Read-PumpSnapshot
                        Assert-PumpTestLocation $check $title
                        if ($check.readings."engine${Engine}_pump_failure" -ne 1) {
                            throw 'Pump test flag changed unexpectedly during the test.'
                        }
                    }
                }
            } catch {
                $testError = $_
            }
        } else {
            $testError = $null
            Write-Output "Recovering the unresolved pump-test journal: $journalPath"
        }

        try {
            $beforeClear = Read-PumpSnapshot
            Assert-PumpTestLocation $beforeClear $title
            $writer.Set($false)
            $cleared = Wait-PumpState $writer $Engine 0 $title
            Start-Sleep -Seconds 1
            $confirmed = Wait-PumpState $writer $Engine 0 $title
            if ($confirmed.readings.absolute_time_seconds -le $cleared.readings.absolute_time_seconds) {
                throw 'Simulator time stopped; cleanup cannot be verified while paused.'
            }
            Save-PumpJournal "$journalPath.resolved" ([pscustomobject]@{
                resolvedUtc = [DateTime]::UtcNow.ToString('o')
            })
            Write-Output 'Cleanup verified: test pump flag, LoVis failure ownership and native failure are clear.'
        } catch {
            $testMessage = if ($testError) { " Test error: $($testError.Exception.Message)." } else { '' }
            throw "CLEANUP NOT VERIFIED. Do not fly. Recovery journal: $journalPath. Cleanup error: $($_.Exception.Message).$testMessage"
        }
        if ($testError) { throw $testError }
    } finally {
        $writer.Dispose()
    }
} finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
