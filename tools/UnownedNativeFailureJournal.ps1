function Write-UnownedNativeRecord {
    param([string]$Path, $Record)
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes(($Record | ConvertTo-Json -Depth 4))
    $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    try {
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush($true)
    } finally {
        $stream.Dispose()
    }
}

function Get-UnownedNativeTime {
    param($Object, [string]$Property, [string]$Description)
    if ($null -eq $Object -or $null -eq $Object.PSObject.Properties[$Property]) {
        throw "$Description is missing."
    }
    $value = $Object.$Property
    if ($value -isnot [int] -and $value -isnot [long] -and
        $value -isnot [double] -and $value -isnot [single] -and $value -isnot [decimal]) {
        throw "$Description must be a finite, nonnegative number."
    }
    $time = [double]$value
    if ([double]::IsNaN($time) -or [double]::IsInfinity($time) -or $time -lt 0) {
        throw "$Description must be a finite, nonnegative number."
    }
    return $time
}

function Assert-UnownedNativeFreshSnapshotPair {
    param($Earlier, $Current, [DateTimeOffset]$NowUtc = [DateTimeOffset]::UtcNow)
    # This precheck cannot establish ownership of a shared failure or prevent later state changes.
    $previousReceived = $null
    foreach ($snapshot in @($Earlier, $Current)) {
        if ($null -eq $snapshot -or $snapshot.readOnly -isnot [bool] -or -not $snapshot.readOnly) {
            throw 'Both snapshots must be read-only telemetry.'
        }
        Assert-PumpTestLocation $snapshot $Earlier.aircraftTitle
        $requested = [DateTimeOffset]::MinValue
        $received = [DateTimeOffset]::MinValue
        if (-not [DateTimeOffset]::TryParseExact($snapshot.requestedUtc, 'o',
                [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$requested) -or
            -not [DateTimeOffset]::TryParseExact($snapshot.receivedUtc, 'o',
                [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$received)) {
            throw 'Snapshot timestamps must be valid round-trip timestamps.'
        }
        if ($requested -gt $received -or $received -gt $NowUtc -or
            ($NowUtc - $requested).TotalSeconds -gt 5 -or
            ($null -ne $previousReceived -and $requested -lt $previousReceived)) {
            throw 'Snapshots must be recent, sequential, and not in the future.'
        }
        $previousReceived = $received
    }
    $earlierTime = Get-UnownedNativeTime $Earlier.readings 'absolute_time_seconds' 'Earlier snapshot time'
    $currentTime = Get-UnownedNativeTime $Current.readings 'absolute_time_seconds' 'Current snapshot time'
    if ($currentTime -le $earlierTime) {
        throw 'Simulator time must advance between fresh snapshots.'
    }
}

function Assert-UnownedNativeNoPendingJournals {
    param([string]$Directory)
    if (-not (Test-Path -LiteralPath $Directory)) { return }
    if (-not (Test-Path -LiteralPath $Directory -PathType Container)) {
        throw 'The test recovery path is not a directory.'
    }
    foreach ($file in Get-ChildItem -LiteralPath $Directory -Filter '*.json' -File -ErrorAction Stop) {
        $journal = Get-Content -LiteralPath $file.FullName -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
        if ($journal -isnot [pscustomobject]) {
            throw "Invalid test journal: $($file.FullName)"
        }
        $version = $journal.PSObject.Properties['version']
        $legacyProbe = -not $version -and $file.Name -like 'ownership-probe-*.json' -and
            $journal.PSObject.Properties['originalOwnership'] -and $journal.originalOwnership -eq 0
        if ((-not $legacyProbe -and (-not $version -or $version.Value -notin 1,2)) -or
            $journal.engine -notin 1,2 -or $journal.simProcessId -le 0 -or
            [string]::IsNullOrWhiteSpace($journal.simStartUtc) -or
            [string]::IsNullOrWhiteSpace($journal.aircraftTitle)) {
            throw "Invalid test journal: $($file.FullName)"
        }
        $markerPath = "$($file.FullName).resolved"
        if (-not (Test-Path -LiteralPath $markerPath -PathType Leaf)) {
            throw "An earlier test is unresolved: $($file.FullName)"
        }
        $marker = (Get-Content -LiteralPath $markerPath -Raw -ErrorAction Stop).Trim()
        $timestamp = [DateTimeOffset]::MinValue
        if ($marker.StartsWith('{')) {
            $resolved = $marker | ConvertFrom-Json -ErrorAction Stop
            if ($resolved.PSObject.Properties['resolvedUtc']) { $marker = $resolved.resolvedUtc }
            elseif ($resolved.PSObject.Properties['recordedUtc']) { $marker = $resolved.recordedUtc }
            else { throw "Invalid resolution record: $markerPath" }
        }
        if (-not [DateTimeOffset]::TryParse($marker, [ref]$timestamp)) {
            throw "Invalid resolution timestamp: $markerPath"
        }
    }
}

function Assert-UnownedNativeSameSimulator {
    param($Before, $After)
    if ($null -eq $Before -or $null -eq $After -or $Before.Id -le 0 -or
        $Before.Id -ne $After.Id -or $Before.StartTime.ToUniversalTime() -ne $After.StartTime.ToUniversalTime()) {
        throw 'The simulator process changed during the preflight.'
    }
}

function Read-UnownedNativeStageTime {
    param([string]$Path, [double]$PreviousTime)
    $record = Get-Content -LiteralPath $Path -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    $time = Get-UnownedNativeTime $record 'simTime' "Journal stage time in $Path"
    if ($time -le $PreviousTime) {
        throw "Journal stage in $Path is not newer than the preceding stage."
    }
    return $time
}

function Read-UnownedNativeJournal {
    param([string]$Path, [int]$SimProcessId, [string]$SimStartUtc)
    $journal = Get-Content -LiteralPath $Path -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    if ($journal.version -ne 1 -or $journal.scenario -ne 'unowned-native-failure' -or
        $journal.engine -notin 1,2 -or $journal.originalNativeFailure -ne 0 -or
        $journal.testFailureConfirmed -isnot [bool] -or $journal.testFailureConfirmed -or
        $SimProcessId -le 0 -or [string]::IsNullOrWhiteSpace($SimStartUtc) -or
        $journal.simProcessId -ne $SimProcessId -or $journal.simStartUtc -ne $SimStartUtc) {
        throw 'Invalid journal or mismatched simulator session.'
    }
    $null = Get-UnownedNativeTime $journal 'baselineTime' 'Journal baseline time'
    return $journal
}

function New-UnownedNativeJournal {
    param([string]$Path, $Snapshot, [int]$Engine, [int]$SimProcessId, [string]$SimStartUtc, $EarlierSnapshot)
    if ($Engine -notin 1,2 -or $SimProcessId -le 0 -or [string]::IsNullOrWhiteSpace($SimStartUtc)) {
        throw 'A valid engine and simulator session are required.'
    }
    Assert-UnownedNativeFreshSnapshotPair $EarlierSnapshot $Snapshot
    Assert-UnownedNativeFailureBaseline $EarlierSnapshot $Snapshot.aircraftTitle
    Assert-UnownedNativeFailureBaseline $Snapshot $Snapshot.aircraftTitle
    $baselineTime = Get-UnownedNativeTime $Snapshot.readings 'absolute_time_seconds' 'Snapshot time'
    Write-UnownedNativeRecord $Path ([pscustomobject]@{
        version = 1
        scenario = 'unowned-native-failure'
        engine = $Engine
        originalNativeFailure = 0
        testFailureConfirmed = $false
        aircraftTitle = $Snapshot.aircraftTitle
        simProcessId = $SimProcessId
        simStartUtc = $SimStartUtc
        baselineTime = $baselineTime
        createdUtc = [DateTime]::UtcNow.ToString('o')
    })
}

function Start-UnownedNativeInjectionRecord {
    param([string]$Path, $Snapshot, [int]$SimProcessId, [string]$SimStartUtc, $EarlierSnapshot)
    $journal = Read-UnownedNativeJournal $Path $SimProcessId $SimStartUtc
    Assert-UnownedNativeFreshSnapshotPair $EarlierSnapshot $Snapshot
    Assert-UnownedNativeFailureBaseline $EarlierSnapshot $journal.aircraftTitle
    Assert-UnownedNativeFailureBaseline $Snapshot $journal.aircraftTitle
    $snapshotTime = Get-UnownedNativeTime $Snapshot.readings 'absolute_time_seconds' 'Snapshot time'
    if ((Get-UnownedNativeTime $EarlierSnapshot.readings 'absolute_time_seconds' 'Earlier snapshot time') -le $journal.baselineTime) {
        throw 'Both injection snapshots must follow the journal baseline.'
    }
    Write-UnownedNativeRecord "$Path.injection-attempted" ([pscustomobject]@{
        simTime = $snapshotTime
        recordedUtc = [DateTime]::UtcNow.ToString('o')
    })
}

function Confirm-UnownedNativeFailureRecord {
    param([string]$Path, $Snapshot, [int]$SimProcessId, [string]$SimStartUtc, $EarlierSnapshot)
    $journal = Read-UnownedNativeJournal $Path $SimProcessId $SimStartUtc
    $attemptTime = Read-UnownedNativeStageTime "$Path.injection-attempted" $journal.baselineTime
    $snapshotTime = Get-UnownedNativeTime $Snapshot.readings 'absolute_time_seconds' 'Snapshot time'
    $journal.testFailureConfirmed = $true
    Assert-UnownedNativeFreshSnapshotPair $EarlierSnapshot $Snapshot
    if ((Get-UnownedNativeTime $EarlierSnapshot.readings 'absolute_time_seconds' 'Earlier snapshot time') -le $attemptTime) {
        throw 'Both confirmation snapshots must follow the injection attempt.'
    }
    Assert-UnownedNativeRecovery $EarlierSnapshot $journal $SimProcessId $SimStartUtc
    Assert-UnownedNativeRecovery $Snapshot $journal $SimProcessId $SimStartUtc
    Write-UnownedNativeRecord "$Path.confirmed" ([pscustomobject]@{
        simTime = $snapshotTime
        recordedUtc = [DateTime]::UtcNow.ToString('o')
    })
}

function Start-UnownedNativeRecoveryRecord {
    param([string]$Path, $Snapshot, [int]$SimProcessId, [string]$SimStartUtc, $EarlierSnapshot)
    $journal = Read-UnownedNativeJournal $Path $SimProcessId $SimStartUtc
    $attemptTime = Read-UnownedNativeStageTime "$Path.injection-attempted" $journal.baselineTime
    $confirmedTime = Read-UnownedNativeStageTime "$Path.confirmed" $attemptTime
    $snapshotTime = Get-UnownedNativeTime $Snapshot.readings 'absolute_time_seconds' 'Snapshot time'
    if (Test-Path -LiteralPath "$Path.resolved") { throw 'The journal is resolved.' }
    $journal.testFailureConfirmed = $true
    Assert-UnownedNativeFreshSnapshotPair $EarlierSnapshot $Snapshot
    if ((Get-UnownedNativeTime $EarlierSnapshot.readings 'absolute_time_seconds' 'Earlier snapshot time') -le $confirmedTime) {
        throw 'Both recovery snapshots must follow the failure confirmation.'
    }
    Assert-UnownedNativeRecovery $EarlierSnapshot $journal $SimProcessId $SimStartUtc
    Assert-UnownedNativeRecovery $Snapshot $journal $SimProcessId $SimStartUtc
    Write-UnownedNativeRecord "$Path.recovery-attempted" ([pscustomobject]@{
        simTime = $snapshotTime
        recordedUtc = [DateTime]::UtcNow.ToString('o')
    })
}

function Complete-UnownedNativeRecoveryRecord {
    param([string]$Path, $Snapshot, [int]$SimProcessId, [string]$SimStartUtc, $EarlierSnapshot)
    $journal = Read-UnownedNativeJournal $Path $SimProcessId $SimStartUtc
    $injectionTime = Read-UnownedNativeStageTime "$Path.injection-attempted" $journal.baselineTime
    $confirmedTime = Read-UnownedNativeStageTime "$Path.confirmed" $injectionTime
    $attemptTime = Read-UnownedNativeStageTime "$Path.recovery-attempted" $confirmedTime
    $snapshotTime = Get-UnownedNativeTime $Snapshot.readings 'absolute_time_seconds' 'Snapshot time'
    Assert-UnownedNativeFreshSnapshotPair $EarlierSnapshot $Snapshot
    if ((Get-UnownedNativeTime $EarlierSnapshot.readings 'absolute_time_seconds' 'Earlier snapshot time') -le $attemptTime) {
        throw 'Both resolution snapshots must follow the recovery attempt.'
    }
    Assert-UnownedNativeFailureBaseline $EarlierSnapshot $journal.aircraftTitle
    Assert-UnownedNativeFailureBaseline $Snapshot $journal.aircraftTitle
    Write-UnownedNativeRecord "$Path.resolved" ([pscustomobject]@{
        simTime = $snapshotTime
        recordedUtc = [DateTime]::UtcNow.ToString('o')
    })
}
