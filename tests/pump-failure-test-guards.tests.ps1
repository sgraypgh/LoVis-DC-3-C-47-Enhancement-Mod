$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\tools\PumpFailureTestGuards.ps1')
. (Join-Path $PSScriptRoot '..\tools\UnownedNativeFailureJournal.ps1')

function New-BaselineSnapshot {
    $readings = [ordered]@{
        on_ground = 1
        parking_brake = 1
        parking_brake_indicator = 1
        indicated_airspeed_knots = 0
        absolute_time_seconds = 100
        main_bus_volts = 24
        overhaul_engine_command = 0
    }
    foreach ($engine in 1,2) {
        foreach ($suffix in 'rpm','combustion','failed','custom_failure','fire','pump_failure',
                            'failure_owned','boost_switch','native_boost_on','custom_boost_on',
                            'carb_ice_pct','plug_fouling_pct','fault_bits','generator_failure',
                            'generator_regulator_failure','generator_relay_tripped','overheat_count') {
            $readings["engine${engine}_$suffix"] = 0
        }
        foreach ($suffix in 'health_pct','prop_health_pct','generator_health_pct') {
            $readings["engine${engine}_$suffix"] = 100
        }
    }
    return [pscustomobject]@{
        readOnly = $true
        aircraftTitle = 'Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic'
        readings = [pscustomobject]$readings
    }
}

function Assert-Rejected {
    param([scriptblock]$Action, [string]$Case)
    $rejected = $false
    try { & $Action } catch { $rejected = $true }
    if (-not $rejected) { throw "Guard failed to reject: $Case" }
}

$snapshot = New-BaselineSnapshot
Assert-PumpTestLocation $snapshot $snapshot.aircraftTitle
Assert-PumpTestBaseline $snapshot 1
Assert-PumpTestBaseline $snapshot 2
'PASS: stopped Classic accepts either clear engine baseline'

$snapshot = New-BaselineSnapshot
Assert-UnownedNativeFailureBaseline $snapshot $snapshot.aircraftTitle
$snapshot.readings.engine2_failed = 1
Assert-Rejected { Assert-UnownedNativeFailureBaseline $snapshot $snapshot.aircraftTitle } 'native failure in baseline'

foreach ($engine in 1,2) {
    $journal = [pscustomobject]@{
        version = 1
        scenario = 'unowned-native-failure'
        engine = $engine
        originalNativeFailure = 0
        testFailureConfirmed = $true
        simProcessId = 1234
        simStartUtc = 'test-session'
        aircraftTitle = 'Douglas DC-3 Pennsylvania Central NC25693 - Pax Classic'
    }
    $snapshot = New-BaselineSnapshot
    $snapshot.readings."engine${engine}_failed" = 1
    Assert-UnownedNativeRecovery $snapshot $journal 1234 'test-session'
    Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 5678 'test-session' } 'different process'
    Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 1234 'other-session' } 'different session'
    $journal.testFailureConfirmed = $false
    Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 1234 'test-session' } 'unconfirmed failure'
    $journal.testFailureConfirmed = 'true'
    Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 1234 'test-session' } 'non-boolean confirmation'
    $journal.testFailureConfirmed = $true
    $snapshot.readings."engine${engine}_failed" = 0
    Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 1234 'test-session' } 'failure already clear'
    $snapshot.readings."engine${engine}_failed" = 1
    foreach ($suffix in 'custom_failure','fire','pump_failure','failure_owned','boost_switch') {
        $snapshot.readings."engine${engine}_$suffix" = 1
        Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 1234 'test-session' } "concurrent $suffix"
        $snapshot.readings."engine${engine}_$suffix" = 0
    }
    $other = if ($engine -eq 1) { 2 } else { 1 }
    $snapshot.readings."engine${other}_failed" = 1
    Assert-Rejected { Assert-UnownedNativeRecovery $snapshot $journal 1234 'test-session' } 'other engine failure'
}
'PASS: unowned native-failure recovery requires a confirmed matching journal and a guarded state'

$now = [DateTimeOffset]::UtcNow
function New-FreshSnapshotPair {
    param([DateTimeOffset]$Now)
    $earlier = New-BaselineSnapshot
    $current = New-BaselineSnapshot
    $earlier | Add-Member -NotePropertyName requestedUtc -NotePropertyValue $Now.AddSeconds(-2).ToString('o')
    $earlier | Add-Member -NotePropertyName receivedUtc -NotePropertyValue $Now.AddSeconds(-1.5).ToString('o')
    $current | Add-Member -NotePropertyName requestedUtc -NotePropertyValue $Now.AddSeconds(-1).ToString('o')
    $current | Add-Member -NotePropertyName receivedUtc -NotePropertyValue $Now.AddSeconds(-0.5).ToString('o')
    $current.readings.absolute_time_seconds = 101
    return @($earlier, $current)
}
$pair = New-FreshSnapshotPair $now
Assert-UnownedNativeFreshSnapshotPair $pair[0] $pair[1] $now
$pair[0].requestedUtc = $now.AddSeconds(-5).ToString('o')
Assert-UnownedNativeFreshSnapshotPair $pair[0] $pair[1] $now
foreach ($case in 'stale', 'future', 'invalid', 'reversed', 'overlap', 'paused', 'different aircraft', 'not read-only') {
    $pair = New-FreshSnapshotPair $now
    switch ($case) {
        'stale' { $pair[0].requestedUtc = $now.AddSeconds(-5.01).ToString('o') }
        'future' { $pair[1].receivedUtc = $now.AddSeconds(1).ToString('o') }
        'invalid' { $pair[1].requestedUtc = 'invalid' }
        'reversed' { $pair[1].receivedUtc = $now.AddSeconds(-1.1).ToString('o') }
        'overlap' { $pair[1].requestedUtc = $now.AddSeconds(-1.75).ToString('o') }
        'paused' { $pair[1].readings.absolute_time_seconds = 100 }
        'different aircraft' { $pair[1].aircraftTitle = 'Other Classic' }
        'not read-only' { $pair[1].readOnly = $false }
    }
    Assert-Rejected { Assert-UnownedNativeFreshSnapshotPair $pair[0] $pair[1] $now } $case
}
'PASS: snapshot pairs must be recent, sequential, matching and advancing'

$processBefore = [pscustomobject]@{ Id = 1234; StartTime = [DateTime]::UtcNow }
$processAfter = [pscustomobject]@{ Id = 1234; StartTime = $processBefore.StartTime }
Assert-UnownedNativeSameSimulator $processBefore $processAfter
$processAfter.Id = 5678
Assert-Rejected { Assert-UnownedNativeSameSimulator $processBefore $processAfter } 'simulator process changed'
$processAfter.Id = 1234
$processAfter.StartTime = $processBefore.StartTime.AddSeconds(1)
Assert-Rejected { Assert-UnownedNativeSameSimulator $processBefore $processAfter } 'process ID reused'
'PASS: preflight rejects a different or restarted simulator process'

function New-EarlierJournalSnapshot {
    param($Snapshot)
    $now = [DateTimeOffset]::UtcNow
    $Snapshot | Add-Member -NotePropertyName requestedUtc -NotePropertyValue $now.AddSeconds(-1).ToString('o') -Force
    $Snapshot | Add-Member -NotePropertyName receivedUtc -NotePropertyValue $now.AddSeconds(-0.5).ToString('o') -Force
    $earlier = $Snapshot | ConvertTo-Json -Depth 4 | ConvertFrom-Json
    $earlier.requestedUtc = $now.AddSeconds(-2).ToString('o')
    $earlier.receivedUtc = $now.AddSeconds(-1.5).ToString('o')
    if ($null -ne $earlier.readings.absolute_time_seconds) {
        $earlier.readings.absolute_time_seconds -= 0.5
    }
    return $earlier
}

$journalDir = Join-Path $env:TEMP ("LoVis-UnownedJournal-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $journalDir | Out-Null
$journalPath = Join-Path $journalDir 'test.json'
$badPath = Join-Path $journalDir 'invalid.json'
$scanPath = $null
$scanDir = $null
$legacyPath = $null
try {
    $snapshot = New-BaselineSnapshot
    Assert-Rejected { New-UnownedNativeJournal $journalPath $snapshot 1 1234 'test-session' } 'baseline without snapshot pair'
    if (Test-Path -LiteralPath $journalPath) { throw 'Rejected baseline created a journal.' }
    New-UnownedNativeJournal $journalPath $snapshot 1 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { New-UnownedNativeJournal $journalPath $snapshot 1 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'existing journal'
    Assert-Rejected { Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'paused injection'
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'missing injection attempt'
    $snapshot.readings.absolute_time_seconds = 101
    Assert-Rejected { Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' } 'injection without snapshot pair'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.requestedUtc = [DateTimeOffset]::UtcNow.AddSeconds(-10).ToString('o')
    Assert-Rejected { Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' $earlier } 'stale injection pair'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.engine2_failed = 1
    Assert-Rejected { Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' $earlier } 'earlier baseline failure'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.absolute_time_seconds = 100
    Assert-Rejected { Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' $earlier } 'injection snapshot predates baseline'
    if (Test-Path -LiteralPath "$journalPath.injection-attempted") { throw 'Rejected injection created a reservation.' }
    Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { Start-UnownedNativeInjectionRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'duplicate injection attempt'
    $snapshot.readings.engine1_failed = 1
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'paused confirmation'
    $snapshot.readings.absolute_time_seconds = 102
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $journalPath $snapshot 1234 'test-session' } 'confirmation without snapshot pair'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.engine1_failed = 0
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $journalPath $snapshot 1234 'test-session' $earlier } 'failure absent in earlier confirmation snapshot'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.absolute_time_seconds = 101
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $journalPath $snapshot 1234 'test-session' $earlier } 'confirmation snapshot predates injection'
    if (Test-Path -LiteralPath "$journalPath.confirmed") { throw 'Rejected confirmation created a marker.' }
    Confirm-UnownedNativeFailureRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'paused recovery'
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 5678 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'different simulator process'
    $snapshot.readings.absolute_time_seconds = 103
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' } 'recovery without snapshot pair'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.engine1_failed = 0
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' $earlier } 'failure absent in earlier recovery snapshot'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.absolute_time_seconds = 102
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' $earlier } 'recovery snapshot predates confirmation'
    if (Test-Path -LiteralPath "$journalPath.recovery-attempted") { throw 'Rejected recovery created a reservation.' }
    Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'duplicate uncertain recovery'
    $snapshot.readings.absolute_time_seconds = 104
    Assert-Rejected { Complete-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'failure still active'
    $snapshot.readings.engine1_failed = 0
    Assert-Rejected { Complete-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' } 'resolution without snapshot pair'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.engine1_failed = 1
    Assert-Rejected { Complete-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' $earlier } 'failure active in earlier resolution snapshot'
    $earlier = New-EarlierJournalSnapshot $snapshot
    $earlier.readings.absolute_time_seconds = 103
    Assert-Rejected { Complete-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' $earlier } 'resolution snapshot predates recovery'
    if (Test-Path -LiteralPath "$journalPath.resolved") { throw 'Rejected resolution created a marker.' }
    Complete-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $journalPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'resolved journal'
    'PASS: offline journal records one attempt and never retries an uncertain toggle'

    $snapshot = New-BaselineSnapshot
    New-UnownedNativeJournal $badPath $snapshot 1 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { Start-UnownedNativeInjectionRecord $badPath $snapshot 1234 'other-session' (New-EarlierJournalSnapshot $snapshot) } 'different simulator start time'
    $snapshot.readings.absolute_time_seconds = 101
    Start-UnownedNativeInjectionRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    $snapshot.readings.absolute_time_seconds = 102
    $snapshot.readings.engine1_failed = 1
    Set-Content -LiteralPath "$badPath.injection-attempted" -Value '{"simTime":null}'
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'null attempt time'
    Set-Content -LiteralPath "$badPath.injection-attempted" -Value '{"simTime":'
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'interrupted attempt record'
    $snapshot.readings.engine1_failed = 0
    Assert-Rejected { Start-UnownedNativeInjectionRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'interrupted attempt must not be retried'
    $snapshot.readings.engine1_failed = 1
    Set-Content -LiteralPath "$badPath.injection-attempted" -Value '{"simTime":99}'
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'attempt predates baseline'
    Set-Content -LiteralPath "$badPath.injection-attempted" -Value '{"simTime":101}'
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'missing confirmation'
    $snapshot.readings.absolute_time_seconds = $null
    Assert-Rejected { Confirm-UnownedNativeFailureRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'null snapshot time'
    $snapshot.readings.absolute_time_seconds = 102
    Confirm-UnownedNativeFailureRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    $snapshot.readings.absolute_time_seconds = 103
    Assert-Rejected { Complete-UnownedNativeRecoveryRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'missing recovery attempt'
    Set-Content -LiteralPath "$badPath.confirmed" -Value '{"simTime":101}'
    Assert-Rejected { Start-UnownedNativeRecoveryRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'confirmation not newer than attempt'
    Set-Content -LiteralPath "$badPath.confirmed" -Value '{"simTime":102}'
    Start-UnownedNativeRecoveryRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    $snapshot.readings.engine1_failed = 0
    $snapshot.readings.absolute_time_seconds = 104
    Set-Content -LiteralPath "$badPath.recovery-attempted" -Value '{"simTime":null}'
    Assert-Rejected { Complete-UnownedNativeRecoveryRecord $badPath $snapshot 1234 'test-session' (New-EarlierJournalSnapshot $snapshot) } 'invalid recovery attempt'
    'PASS: invalid, interrupted, out-of-order and missing journal records are rejected'

    $scanDir = Join-Path $journalDir 'scan'
    New-Item -ItemType Directory -Path $scanDir | Out-Null
    $scanPath = Join-Path $scanDir 'pump-test.json'
    $snapshot = New-BaselineSnapshot
    New-UnownedNativeJournal $scanPath $snapshot 1 1234 'test-session' (New-EarlierJournalSnapshot $snapshot)
    Assert-Rejected { Assert-UnownedNativeNoPendingJournals $scanDir } 'unresolved prior journal'
    Set-Content -LiteralPath "$scanPath.resolved" -Value '{"resolvedUtc":'
    Assert-Rejected { Assert-UnownedNativeNoPendingJournals $scanDir } 'interrupted resolution marker'
    Set-Content -LiteralPath "$scanPath.resolved" -Value '{"resolvedUtc":"2026-01-01T00:00:00Z"}'
    Assert-UnownedNativeNoPendingJournals $scanDir
    Set-Content -LiteralPath "$scanPath.resolved" -Value '2026-01-01T00:00:00Z'
    Assert-UnownedNativeNoPendingJournals $scanDir
    $legacyPath = Join-Path $scanDir 'ownership-probe-old.json'
    Set-Content -LiteralPath $legacyPath -Value '{"aircraftTitle":"Classic","simProcessId":1234,"simStartUtc":"test-session","engine":1,"originalOwnership":0}'
    Set-Content -LiteralPath "$legacyPath.resolved" -Value '2026-01-01T00:00:00Z'
    Assert-UnownedNativeNoPendingJournals $scanDir
    Set-Content -LiteralPath $scanPath -Value '{"version":'
    Assert-Rejected { Assert-UnownedNativeNoPendingJournals $scanDir } 'interrupted prior journal'
    'PASS: preflight rejects unresolved or invalid prior journals and accepts existing marker formats'
} finally {
    if ($scanPath) {
        foreach ($file in $scanPath, "$scanPath.resolved", $legacyPath, "$legacyPath.resolved") {
            if (-not $file -or $file -eq '.resolved') { continue }
            if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
        }
        if (Test-Path -LiteralPath $scanDir) { Remove-Item -LiteralPath $scanDir }
    }
    foreach ($path in $journalPath, $badPath) {
        foreach ($suffix in '', '.injection-attempted', '.confirmed', '.recovery-attempted', '.resolved') {
            $file = "$path$suffix"
            if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
        }
    }
    Remove-Item -LiteralPath $journalDir
}

foreach ($change in @(
    @('on_ground',0), @('parking_brake',0), @('indicated_airspeed_knots',2),
    @('engine1_rpm',50), @('engine2_combustion',1)
)) {
    $snapshot = New-BaselineSnapshot
    $snapshot.readings.($change[0]) = $change[1]
    Assert-Rejected { Assert-PumpTestLocation $snapshot $snapshot.aircraftTitle } $change[0]
}
$snapshot = New-BaselineSnapshot
$snapshot.aircraftTitle = 'DC-3 Retrofit'
Assert-Rejected { Assert-PumpTestLocation $snapshot $snapshot.aircraftTitle } 'non-Classic title'
$snapshot = New-BaselineSnapshot
Assert-Rejected { Assert-PumpTestLocation $snapshot 'different aircraft' } 'aircraft changed'
'PASS: wrong aircraft, motion, brake, or running engine are rejected'

foreach ($engine in 1,2) {
    foreach ($suffix in 'failed','custom_failure','fire','pump_failure','failure_owned',
                        'native_boost_on','custom_boost_on') {
        $snapshot = New-BaselineSnapshot
        $snapshot.readings."engine${engine}_$suffix" = 1
        Assert-Rejected { Assert-PumpTestBaseline $snapshot $engine } "engine $engine $suffix"
    }
}
'PASS: pre-existing target-engine faults, ownership and boost sources are rejected'

$snapshot = New-BaselineSnapshot
Assert-PoweredBoostBaseline $snapshot 1
$snapshot.readings.main_bus_volts = 18
Assert-Rejected { Assert-PoweredBoostBaseline $snapshot 1 } 'insufficient boost voltage'
$snapshot.readings.main_bus_volts = 24
$snapshot.readings.engine1_boost_switch = 1
Assert-Rejected { Assert-PoweredBoostBaseline $snapshot 1 } 'boost switch already on'

foreach ($engine in 1,2) {
    $snapshot = New-BaselineSnapshot
    $snapshot.readings."engine${engine}_pump_failure" = 1
    if (Test-PoweredBoostBypass $snapshot $engine) { throw 'Boost bypass accepted with boost off.' }
    foreach ($boost in 'native_boost_on','custom_boost_on') {
        $snapshot = New-BaselineSnapshot
        $snapshot.readings."engine${engine}_pump_failure" = 1
        $snapshot.readings."engine${engine}_$boost" = 1
        if (-not (Test-PoweredBoostBypass $snapshot $engine)) { throw "Powered $boost should bypass engine $engine pump failure." }
        $snapshot.readings.main_bus_volts = 18
        if (Test-PoweredBoostBypass $snapshot $engine) { throw 'Boost must not bypass at 18 V.' }
        $snapshot.readings.main_bus_volts = 24
        foreach ($suffix in 'failed','failure_owned') {
            $snapshot.readings."engine${engine}_$suffix" = 1
            if (Test-PoweredBoostBypass $snapshot $engine) { throw "Boost bypass accepted active $suffix." }
            $snapshot.readings."engine${engine}_$suffix" = 0
        }
    }
    foreach ($suffix in 'custom_failure','fire') {
        $snapshot = New-BaselineSnapshot
        $snapshot.readings."engine${engine}_pump_failure" = 1
        $snapshot.readings."engine${engine}_$suffix" = 1
        Assert-Rejected { Test-PoweredBoostBypass $snapshot $engine } "concurrent $suffix"
    }
    $snapshot = New-BaselineSnapshot
    Assert-Rejected { Test-PoweredBoostBypass $snapshot $engine } 'pump flag not set'
}
'PASS: powered boost bypass requires the test fault, voltage, boost and cleared native ownership'

foreach ($engine in 1,2) {
    $snapshot = New-BaselineSnapshot
    $snapshot.readings.main_bus_volts = 18
    $snapshot.readings."engine${engine}_boost_switch" = 1
    Assert-UnpoweredBoostBaseline $snapshot $engine
    $snapshot.readings.main_bus_volts = 18.01
    Assert-Rejected { Assert-UnpoweredBoostBaseline $snapshot $engine } 'powered bus'
    $snapshot.readings.main_bus_volts = 18
    $snapshot.readings."engine${engine}_boost_switch" = 0
    Assert-Rejected { Assert-UnpoweredBoostBaseline $snapshot $engine } 'boost switch off'
    $snapshot.readings."engine${engine}_boost_switch" = 1
    $snapshot.readings."engine${engine}_pump_failure" = 1
    $snapshot.readings."engine${engine}_failed" = 1
    $snapshot.readings."engine${engine}_failure_owned" = 1
    Assert-UnpoweredBoostFailure $snapshot $engine
    foreach ($suffix in 'boost_switch','pump_failure','failed','failure_owned') {
        $snapshot.readings."engine${engine}_$suffix" = 0
        Assert-Rejected { Assert-UnpoweredBoostFailure $snapshot $engine } "missing $suffix"
        $snapshot.readings."engine${engine}_$suffix" = 1
    }
    foreach ($suffix in 'custom_failure','fire') {
        $snapshot.readings."engine${engine}_$suffix" = 1
        Assert-Rejected { Assert-UnpoweredBoostFailure $snapshot $engine } "concurrent $suffix"
        $snapshot.readings."engine${engine}_$suffix" = 0
    }
    $snapshot.readings.main_bus_volts = 18.01
    Assert-Rejected { Assert-UnpoweredBoostFailure $snapshot $engine } 'bus powered during test'
}
'PASS: unpowered boost requires the switch on and preserves the owned native failure'

$tokens = $null
$parseErrors = $null
$scriptPath = (Resolve-Path (Join-Path $PSScriptRoot '..\tools\Test-MsfsPumpFailure.ps1')).ProviderPath
$ast = [System.Management.Automation.Language.Parser]::ParseFile($scriptPath, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count -ne 0) { throw 'Pump test script failed to parse.' }
$modeBranches = @($ast.FindAll({
    param($node)
    if ($node -isnot [System.Management.Automation.Language.IfStatementAst]) { return $false }
    $conditions = @($node.Clauses | ForEach-Object { $_.Item1.Extent.Text })
    return ($conditions -contains '$ObserveBoost' -and $conditions -contains '$ObserveUnpoweredBoost')
}, $true))
$monitorFound = $false
$overhaulMonitorFound = $false
foreach ($branch in $modeBranches) {
    foreach ($clause in $branch.Clauses) {
        if ($clause.Item1.Extent.Text -eq '$ObserveUnpoweredBoost') {
            $calls = @($clause.Item2.FindAll({
                param($node)
                $node -is [System.Management.Automation.Language.CommandAst] -and
                    $node.GetCommandName() -eq 'Assert-UnpoweredBoostFailure'
            }, $true))
            if ($calls.Count -gt 0) { $monitorFound = $true }
        }
        if ($clause.Item1.Extent.Text -eq '$ObserveOverhaul') {
            $calls = @($clause.Item2.FindAll({
                param($node)
                $node -is [System.Management.Automation.Language.CommandAst] -and
                    $node.GetCommandName() -eq 'Test-EngineOverhaulReset'
            }, $true))
            if ($calls.Count -gt 0) { $overhaulMonitorFound = $true }
        }
    }
}
if (-not $monitorFound) { throw 'Unpowered boost mode does not execute its failure monitor.' }
'PASS: unpowered boost mode reaches its dedicated failure monitor'
if (-not $overhaulMonitorFound) { throw 'Overhaul mode does not execute its reset monitor.' }
'PASS: overhaul mode reaches its dedicated reset monitor'

foreach ($engine in 1,2) {
    $snapshot = New-BaselineSnapshot
    $snapshot.readings."engine${engine}_boost_switch" = 1
    $snapshot.readings."engine${engine}_native_boost_on" = 1
    Assert-CombinedFailureBaseline $snapshot $engine
    foreach ($suffix in 'failed','custom_failure','fire','pump_failure','failure_owned') {
        $snapshot.readings."engine${engine}_$suffix" = 1
        Assert-Rejected { Assert-CombinedFailureBaseline $snapshot $engine } "pre-existing $suffix"
        $snapshot.readings."engine${engine}_$suffix" = 0
    }
    $snapshot.readings.main_bus_volts = 18
    Assert-Rejected { Assert-CombinedFailureBaseline $snapshot $engine } 'combined test without power'
    $snapshot.readings.main_bus_volts = 24
    $snapshot.readings."engine${engine}_boost_switch" = 0
    Assert-Rejected { Assert-CombinedFailureBaseline $snapshot $engine } 'combined test with boost switch off'
    $snapshot.readings."engine${engine}_boost_switch" = 1
    $snapshot.readings."engine${engine}_native_boost_on" = 0
    Assert-Rejected { Assert-CombinedFailureBaseline $snapshot $engine } 'combined test with boost inactive'
    $snapshot.readings."engine${engine}_custom_boost_on" = 1
    Assert-CombinedFailureBaseline $snapshot $engine
}
'PASS: combined failure baseline requires powered boost and no pre-existing failure'

$snapshot = New-BaselineSnapshot
Assert-OverhaulBaseline $snapshot
if (-not (Test-EngineOverhaulReset $snapshot)) { throw 'Clear overhauled snapshot was rejected.' }
foreach ($property in 'parking_brake_indicator','overhaul_engine_command') {
    $snapshot = New-BaselineSnapshot
    $snapshot.readings.$property = if ($property -eq 'parking_brake_indicator') { 0 } else { 1 }
    Assert-Rejected { Assert-OverhaulBaseline $snapshot } "invalid $property"
}
foreach ($engine in 1,2) {
    $snapshot = New-BaselineSnapshot
    $snapshot.readings."engine${engine}_boost_switch" = 1
    Assert-Rejected { Assert-OverhaulBaseline $snapshot } "engine $engine boost on"
    foreach ($suffix in 'health_pct','prop_health_pct','generator_health_pct') {
        $snapshot = New-BaselineSnapshot
        $snapshot.readings."engine${engine}_$suffix" = 99
        if (Test-EngineOverhaulReset $snapshot) { throw "Overhaul accepted reduced $suffix on engine $engine." }
    }
    foreach ($suffix in 'failed','custom_failure','fire','pump_failure','failure_owned',
                        'carb_ice_pct','plug_fouling_pct','fault_bits','generator_failure',
                        'generator_regulator_failure','generator_relay_tripped','overheat_count') {
        $snapshot = New-BaselineSnapshot
        $snapshot.readings."engine${engine}_$suffix" = 1
        if (Test-EngineOverhaulReset $snapshot) { throw "Overhaul accepted active $suffix on engine $engine." }
    }
}
'PASS: overhaul requires a safe baseline and verifies both engines reset'
