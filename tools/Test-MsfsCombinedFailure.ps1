[CmdletBinding(SupportsShouldProcess=$true, ConfirmImpact='High')]
param(
    [ValidateSet(1,2)]
    [int]$Engine = 1,

    [switch]$Run,

    [string]$RecoverFrom,

    [string]$SimConnectDllPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'PumpFailureTestGuards.ps1')
if ($Run -and $RecoverFrom) { throw 'Choose either -Run or -RecoverFrom.' }

$simulators = @(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue)
if ($simulators.Count -ne 1) { throw 'Expected exactly one running MSFS instance.' }
$sim = $simulators[0]
if (-not $SimConnectDllPath) {
    $clients = @($sim.Modules | Where-Object { $_.ModuleName -eq 'SimConnect.dll' })
    if ($clients.Count -ne 1) { throw 'Cannot find one loaded SimConnect client; specify -SimConnectDllPath.' }
    $SimConnectDllPath = $clients[0].FileName
}
$SimConnectDllPath = (Resolve-Path -LiteralPath $SimConnectDllPath).ProviderPath

function Read-CombinedSnapshot {
    & (Join-Path $PSScriptRoot 'Read-MsfsTelemetry.ps1') -SimConnectDllPath $SimConnectDllPath | ConvertFrom-Json
}

function Save-CombinedJournal($Path, $Value) {
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes(($Value | ConvertTo-Json -Depth 4))
    $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) }
    finally { $stream.Dispose() }
}

function Wait-CombinedState($Writer, [int]$TargetEngine, [string]$Title, [int]$Pump, [int]$EngineFailure, [int]$NativeFailure) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 10) {
        $Writer.CheckMessages()
        $snapshot = Read-CombinedSnapshot
        Assert-PumpTestLocation $snapshot $Title
        Assert-CombinedFailurePower $snapshot $TargetEngine
        $r = $snapshot.readings
        if ($r."engine${TargetEngine}_pump_failure" -eq $Pump -and
            $r."engine${TargetEngine}_custom_failure" -eq $EngineFailure -and
            $r."engine${TargetEngine}_failed" -eq $NativeFailure -and
            $r."engine${TargetEngine}_failure_owned" -eq $NativeFailure) {
            $Writer.CheckMessages()
            return $snapshot
        }
        Start-Sleep -Milliseconds 250
    }
    throw 'Combined failure state was not verified within 10 seconds.'
}

function Wait-CombinedCleanup($Writer, [int]$TargetEngine, [string]$Title) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 10) {
        $Writer.CheckMessages()
        $snapshot = Read-CombinedSnapshot
        Assert-PumpTestLocation $snapshot $Title
        $r = $snapshot.readings
        if ($r."engine${TargetEngine}_pump_failure" -eq 0 -and
            $r."engine${TargetEngine}_custom_failure" -eq 0 -and
            $r."engine${TargetEngine}_fire" -eq 0 -and
            $r."engine${TargetEngine}_failed" -eq 0 -and
            $r."engine${TargetEngine}_failure_owned" -eq 0) {
            $Writer.CheckMessages()
            return $snapshot
        }
        Start-Sleep -Milliseconds 250
    }
    throw 'Combined failure cleanup was not verified within 10 seconds.'
}

$initial = Read-CombinedSnapshot
$title = $initial.aircraftTitle
Assert-PumpTestLocation $initial $title
Start-Sleep -Milliseconds 500
$current = Read-CombinedSnapshot
Assert-PumpTestLocation $current $title
if ($current.readings.absolute_time_seconds -le $initial.readings.absolute_time_seconds) {
    throw 'Simulator time is not advancing.'
}
if ($RecoverFrom) {
    $journalPath = (Resolve-Path -LiteralPath $RecoverFrom).ProviderPath
    $journal = Get-Content -LiteralPath $journalPath -Raw | ConvertFrom-Json
    if ($journal.version -ne 2 -or (Test-Path -LiteralPath "$journalPath.resolved") -or
        $journal.engine -notin 1,2 -or $journal.originalPumpFailure -ne 0 -or
        $journal.originalEngineFailure -ne 0 -or $journal.aircraftTitle -ne $title -or
        $journal.simProcessId -ne $sim.Id -or $journal.simStartUtc -ne $sim.StartTime.ToUniversalTime().ToString('o')) {
        throw 'Recovery journal does not match this running simulator and unresolved test.'
    }
    $Engine = [int]$journal.engine
} else {
    Assert-CombinedFailureBaseline $current $Engine
    if (-not $Run) {
        Write-Output "PRECHECK ONLY: engine $Engine powered boost and failure baseline clear. No variable was written."
        return
    }
}

$action = if ($RecoverFrom) { 'Clear the unresolved test flags' } else { 'Temporarily inject pump and engine failures and restore both flags' }
if (-not $PSCmdlet.ShouldProcess("engine $Engine in $title", $action)) {
    Write-Output 'No variable was written.'
    return
}
if ($Run) {
    throw 'Combined-failure injection is disabled. Obtain explicit approval before enabling a test.'
}

if (-not ('Lovis.MsfsPumpFailureWriter' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'MsfsPumpFailureWriter.cs')
}
$mutex = New-Object Threading.Mutex -ArgumentList $false,'Local\LoVisDC3PumpFailureTest'
$acquired = $false
try {
    try { $acquired = $mutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] {
        $acquired = $true
        throw 'A prior test was interrupted. Inspect and resolve its recovery journal.'
    }
    if (-not $acquired) { throw 'Another LoVis failure test or recovery is running.' }
    $directory = Join-Path $env:LOCALAPPDATA 'LoVis-DC3-Test-Recovery'
    if (-not $RecoverFrom -and (Test-Path -LiteralPath $directory)) {
        foreach ($previous in Get-ChildItem -LiteralPath $directory -Filter 'pump-test-*.json' -File) {
            if (-not (Test-Path -LiteralPath "$($previous.FullName).resolved")) {
                throw "A prior test is unresolved: $($previous.FullName)"
            }
        }
    }
    $writer = New-Object Lovis.MsfsPumpFailureWriter -ArgumentList $SimConnectDllPath,$Engine
    try {
        $testError = $null
        if (-not $RecoverFrom) {
            $current = Read-CombinedSnapshot
            Assert-PumpTestLocation $current $title
            Assert-CombinedFailureBaseline $current $Engine
            New-Item -ItemType Directory -Path $directory -Force | Out-Null
            $journalPath = Join-Path $directory ("pump-test-{0}.json" -f [Guid]::NewGuid().ToString('N'))
            Save-CombinedJournal $journalPath ([pscustomobject]@{
                version = 2; aircraftTitle = $title; simProcessId = $sim.Id
                simStartUtc = $sim.StartTime.ToUniversalTime().ToString('o')
                engine = $Engine; originalPumpFailure = 0; originalEngineFailure = 0
                createdUtc = [DateTime]::UtcNow.ToString('o')
            })
            Write-Output "RECOVERY JOURNAL: $journalPath"
            try {
                $writer.Set($true)
                $null = Wait-CombinedState $writer $Engine $title 1 0 0
                Write-Output 'Pump failure is bypassed by powered boost.'
                $writer.SetEngineFailure($true)
                $first = Wait-CombinedState $writer $Engine $title 1 1 1
                Start-Sleep -Seconds 1
                $confirmed = Wait-CombinedState $writer $Engine $title 1 1 1
                if ($confirmed.readings.absolute_time_seconds -le $first.readings.absolute_time_seconds) {
                    throw 'Simulator time stopped while observing engine failure.'
                }
                Write-Output 'Separate engine failure remains active despite powered boost.'
                $writer.SetEngineFailure($false)
                $null = Wait-CombinedState $writer $Engine $title 1 0 0
                Write-Output 'Clearing the engine failure restored powered pump bypass.'
            } catch { $testError = $_ }
        }

        try {
            $beforeClear = Read-CombinedSnapshot
            Assert-PumpTestLocation $beforeClear $title
            if ($beforeClear.readings."engine${Engine}_fire" -ne 0) {
                throw 'An engine fire is active; automatic cleanup cannot be verified.'
            }
            $writer.SetEngineFailure($false)
            $writer.Set($false)
            $cleared = Wait-CombinedCleanup $writer $Engine $title
            Start-Sleep -Seconds 1
            $confirmed = Wait-CombinedCleanup $writer $Engine $title
            if ($confirmed.readings.absolute_time_seconds -le $cleared.readings.absolute_time_seconds) {
                throw 'Simulator time stopped; cleanup cannot be verified while paused.'
            }
            Save-CombinedJournal "$journalPath.resolved" ([pscustomobject]@{ resolvedUtc = [DateTime]::UtcNow.ToString('o') })
            Write-Output 'Cleanup verified: both test flags, native failure and ownership are clear.'
        } catch {
            $testMessage = if ($testError) { " Test error: $($testError.Exception.Message)." } else { '' }
            throw "CLEANUP NOT VERIFIED. Do not fly. Recovery journal: $journalPath. Cleanup error: $($_.Exception.Message).$testMessage"
        }
        if ($testError) { throw $testError }
    } finally { $writer.Dispose() }
} finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
