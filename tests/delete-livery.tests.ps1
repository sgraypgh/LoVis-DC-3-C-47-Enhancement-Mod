$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$deleter = Join-Path $PSScriptRoot '..\Livery Importer\Delete-LovisLivery.ps1'
$launcher = Join-Path $PSScriptRoot '..\Livery Importer\Delete-LovisLivery.cmd'
if ([IO.File]::ReadAllText($launcher) -notmatch '%~dp0Delete-LovisLivery\.ps1' -or
    [IO.File]::ReadAllText($launcher) -notmatch 'cd /d "%TEMP%"') {
    throw 'Delete launcher must run the adjacent script outside the installed package.'
}
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('lovis-delete-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
$global:LovisDeleteSimulatorRunning = $false
function Get-Process {
    param($Name, $ErrorAction)
    if ($global:LovisDeleteSimulatorRunning) { [pscustomobject]@{Id=42} }
}
function New-Fixture([string]$Base) {
    $files = @{
        'SimObjects\Airplanes\lovis-dc3\aircraft.cfg' = '[FLTSIM.0]' + "`ntitle=`"Native DC-3`"`n"
        'SimObjects\Airplanes\lovis-paint-first\aircraft.cfg' = '[FLTSIM.0]' + "`ntitle=`"Imported Cargo`"`n"
        'SimObjects\Airplanes\lovis-paint-first\texture.Lovis\paint.dds' = 'first paint'
        'SimObjects\Airplanes\lovis-paint-second\aircraft.cfg' = '[FLTSIM.0]' + "`ntitle=`"Imported Troop`"`n"
        'SimObjects\Airplanes\lovis-paint-second\texture.Lovis\paint.dds' = 'second paint'
        'SimObjects\Airplanes\lovis-paint-third\aircraft.cfg' = '[FLTSIM.0]' + "`ntitle=`"Imported Classic`"`n"
        'SimObjects\Airplanes\lovis-paint-default-blue\aircraft.cfg' = '[FLTSIM.0]' + "`ntitle=`"Default Paint`"`n"
        ('html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries\' + ('a' * 64) + '.json') = '{"title":"Imported Cargo","displayName":"Test paint"}'
        ('html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries\' + ('b' * 64) + '.json') = '{"title":"Imported Troop","displayName":"Test paint"}'
        ('html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries\' + ('c' * 64) + '.json') = '{"title":"Imported Classic","displayName":"Test paint"}'
        ('html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries\' + ('d' * 64) + '.json') = '{"title":"Default Paint","displayName":"Default"}'
    }
    foreach ($rel in $files.Keys) {
        $path = Join-Path $Base $rel
        New-Item -ItemType Directory -Path (Split-Path $path -Parent) -Force | Out-Null
        [IO.File]::WriteAllText($path, $files[$rel])
    }
    [IO.File]::WriteAllText((Join-Path $Base 'manifest.json'), '{"content_type":"AIRCRAFT","creator":"Original"}')
    $entries = @(Get-ChildItem -LiteralPath $Base -Recurse -File | Where-Object { $_.Name -ne 'manifest.json' } |
        ForEach-Object { @{path=$_.FullName.Substring($Base.Length+1).Replace('\','/');size=$_.Length;date=$_.LastWriteTimeUtc.ToFileTimeUtc()} })
    [IO.File]::WriteAllText((Join-Path $Base 'layout.json'), (@{content=$entries} | ConvertTo-Json -Depth 6))
}
try {
    $base = Join-Path $testRoot 'base'
    $backup = Join-Path $testRoot 'backups'
    New-Fixture $base
    $native = Join-Path $base 'SimObjects\Airplanes\lovis-dc3\aircraft.cfg'
    $kept = Join-Path $base 'SimObjects\Airplanes\lovis-paint-second\texture.Lovis\paint.dds'
    $nativeHash = (Get-FileHash -LiteralPath $native).Hash
    $keptHash = (Get-FileHash -LiteralPath $kept).Hash
    $layoutBefore = (Get-FileHash -LiteralPath (Join-Path $base 'layout.json')).Hash
    foreach ($title in @('Default Paint','Native DC-3','Missing paint')) {
        $rejected = $false
        try { & $deleter -BasePackagePath $base -BackupRoot $backup -Titles @($title) -Confirmed | Out-Null }
        catch { $rejected = $_.Exception.Message -like '*Not an identifiable imported livery*' }
        if (-not $rejected -or (Get-FileHash -LiteralPath (Join-Path $base 'layout.json')).Hash -cne $layoutBefore) {
            throw "Deletion should reject non-imported or missing title: $title"
        }
    }
    $rejected = $false
    try { & $deleter -BasePackagePath $base -BackupRoot $backup -Titles @('Imported Cargo') | Out-Null }
    catch { $rejected = $_.Exception.Message -like '*requires -Confirmed*' }
    if (-not $rejected) { throw 'Noninteractive deletion must require confirmation.' }
    $insideBackup = Join-Path $base 'unsafe-backup'
    $rejected = $false
    try { & $deleter -BasePackagePath $base -BackupRoot $insideBackup -Titles @('Imported Cargo') -Confirmed | Out-Null }
    catch { $rejected = $_.Exception.Message -like '*must not contain one another*' }
    if (-not $rejected -or (Test-Path -LiteralPath $insideBackup)) {
        throw 'An unsafe backup path must be rejected before creating anything in the package.'
    }
    $global:LovisDeleteSimulatorRunning = $true
    $rejected = $false
    try { & $deleter -BasePackagePath $base -BackupRoot $backup -Titles @('Imported Cargo') -Confirmed | Out-Null }
    catch { $rejected = $_.Exception.Message -like '*Close MSFS*' }
    finally { $global:LovisDeleteSimulatorRunning = $false }
    if (-not $rejected) { throw 'Deletion must reject a running simulator.' }
    & $deleter -BasePackagePath $base -BackupRoot $backup -Titles @('Imported Cargo','Imported Classic') -Confirmed | Out-Null
    foreach ($name in @('lovis-paint-first','lovis-paint-third')) {
        if (Test-Path -LiteralPath (Join-Path $base "SimObjects\Airplanes\$name")) { throw "Selected paint remains: $name" }
    }
    if ((Get-FileHash -LiteralPath $native).Hash -cne $nativeHash -or
        (Get-FileHash -LiteralPath $kept).Hash -cne $keptHash -or
        -not (Test-Path -LiteralPath (Join-Path $base 'SimObjects\Airplanes\lovis-paint-default-blue\aircraft.cfg'))) {
        throw 'Deletion changed a native, default or unselected aircraft.'
    }
    $metadata = Join-Path $base 'html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries'
    if ((Test-Path -LiteralPath (Join-Path $metadata (('a' * 64) + '.json'))) -or
        (Test-Path -LiteralPath (Join-Path $metadata (('c' * 64) + '.json'))) -or
        -not (Test-Path -LiteralPath (Join-Path $metadata (('b' * 64) + '.json')))) {
        throw 'Deletion did not remove exactly the selected metadata.'
    }
    $layout = Get-Content -LiteralPath (Join-Path $base 'layout.json') -Raw | ConvertFrom-Json
    foreach ($entry in $layout.content) {
        $file = Get-Item -LiteralPath (Join-Path $base $entry.path.Replace('/','\'))
        if ($file.Length -ne [long]$entry.size -or $file.LastWriteTimeUtc.ToFileTimeUtc() -ne [long]$entry.date) {
            throw 'Deletion produced invalid layout metadata.'
        }
    }
    $manifest = Get-Content -LiteralPath (Join-Path $base 'manifest.json') -Raw | ConvertFrom-Json
    if ($manifest.creator -ne 'Original' -or [long]$manifest.total_package_size -ne
        [long](Get-ChildItem -LiteralPath $base -Recurse -File | Measure-Object Length -Sum).Sum) {
        throw 'Deletion did not preserve manifest identity or package size.'
    }
    $saved = @(Get-ChildItem -LiteralPath $backup -Directory)
    if ($saved.Count -ne 1 -or -not (Test-Path -LiteralPath (Join-Path $saved[0].FullName 'base\SimObjects\Airplanes\lovis-paint-first\aircraft.cfg')) -or
        (Get-FileHash -LiteralPath (Join-Path $saved[0].FullName 'base\layout.json')).Hash -cne $layoutBefore) {
        throw 'Deletion did not preserve the original package backup.'
    }
    $rollbackBase = Join-Path $testRoot 'rollback\base'
    New-Fixture $rollbackBase
    $originalLayout = (Get-FileHash -LiteralPath (Join-Path $rollbackBase 'layout.json')).Hash
    $global:LovisDeleteFailPath = Join-Path $rollbackBase 'SimObjects\Airplanes\lovis-paint-second\aircraft.cfg'
    $global:LovisDeleteFailOnce = $true
    function Get-FileHash {
        param($LiteralPath)
        if ($global:LovisDeleteFailOnce -and $LiteralPath -eq $global:LovisDeleteFailPath -and
            @(Get-ChildItem -LiteralPath (Split-Path $rollbackBase -Parent) -Force -Directory |
                Where-Object { $_.Name -like '.lovis-delete-rollback-*' }).Count) {
            $global:LovisDeleteFailOnce = $false
            throw 'Test activation failure'
        }
        Microsoft.PowerShell.Utility\Get-FileHash -LiteralPath $LiteralPath
    }
    $rejected = $false
    try { & $deleter -BasePackagePath $rollbackBase -BackupRoot $backup -Titles @('Imported Cargo') -Confirmed | Out-Null }
    catch {
        if ($_.Exception.Message -ne 'Test activation failure') { throw }
        $rejected = $true
    }
    if (-not $rejected -or (Get-FileHash -LiteralPath (Join-Path $rollbackBase 'layout.json')).Hash -cne $originalLayout -or
        -not (Test-Path -LiteralPath (Join-Path $rollbackBase 'SimObjects\Airplanes\lovis-paint-first\aircraft.cfg'))) {
        throw 'A failed activation must restore the original package.'
    }
    Write-Output 'Imported livery deletion tests passed.'
} finally {
    Remove-Item -LiteralPath $testRoot -Recurse -Force
}
