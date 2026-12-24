$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$installer = Join-Path $PSScriptRoot '..\Livery Importer\Install-LovisLiveries.ps1'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('lovis-install-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
function Get-Process { param($Name, $ErrorAction) }
function New-TestPackage([string]$Path, [string]$Type, [hashtable]$Files) {
    New-Item -ItemType Directory -Path $Path -Force | Out-Null
    foreach ($relative in $Files.Keys) {
        $file = Join-Path $Path $relative
        New-Item -ItemType Directory -Path (Split-Path $file -Parent) -Force | Out-Null
        [IO.File]::WriteAllText($file, $Files[$relative])
    }
    [IO.File]::WriteAllText((Join-Path $Path 'manifest.json'), (@{
        content_type=$Type; creator='Preserved creator'; package_order_hint='CUSTOM_SIMOBJECTS_PATCH'
    } | ConvertTo-Json))
    $entries = @(Get-ChildItem -LiteralPath $Path -Recurse -File | Where-Object { $_.Name -ne 'manifest.json' } |
        ForEach-Object { @{path=$_.FullName.Substring($Path.Length+1).Replace('\','/');size=$_.Length;date=$_.LastWriteTimeUtc.ToFileTimeUtc()} })
    [IO.File]::WriteAllText((Join-Path $Path 'layout.json'), (@{content=$entries} | ConvertTo-Json -Depth 6))
}
try {
    $base = Join-Path $testRoot 'base'
    $backup = Join-Path $testRoot 'backup'
    $dc3 = Join-Path $testRoot 'lovis-livery-dc3'
    $c47 = Join-Path $testRoot 'lovis-livery-c47'
    New-Item -ItemType Directory -Path $backup | Out-Null
    $native = 'SimObjects\Airplanes\lovis-dc3\aircraft.cfg'
    $paint = 'SimObjects\Airplanes\lovis-paint-first\aircraft.cfg'
    $texture = 'SimObjects\Airplanes\lovis-paint-first\texture.Lovis\texture.cfg'
    $metadata = 'html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries\first.json'
    New-TestPackage $base 'MISC' @{
        $native="[FLTSIM.0]`ntitle=`"LoVis DC-3 Classic`"`n"
        $texture='Existing identical orphan asset'
    }
    New-TestPackage $dc3 'LIVERY' @{
        $paint="[VARIATION]`nbase_container=`"..\lovis-dc3`"`n[FLTSIM.0]`ntitle=`"LoVis DC-3 - First - Classic`"`n"
        $texture='Existing identical orphan asset'
        $metadata='{"title":"LoVis DC-3 - First - Classic","displayName":"Original paint"}'
    }
    New-TestPackage $c47 'LIVERY' @{
        'SimObjects\Airplanes\lovis-paint-second\aircraft.cfg'="[FLTSIM.0]`ntitle=`"LoVis C-47 - Second - Classic`"`n"
    }
    $nativeHash = (Get-FileHash -LiteralPath (Join-Path $base $native)).Hash
    $paintHash = (Get-FileHash -LiteralPath (Join-Path $dc3 $paint)).Hash
    & $installer -BasePackagePath $base -LiveryPackagePath $dc3,$c47 -BackupRoot $backup
    if (Test-Path -LiteralPath $dc3) { throw 'Separate DC-3 registrations remain active.' }
    if (Test-Path -LiteralPath $c47) { throw 'Separate C-47 registrations remain active.' }
    if ((Get-FileHash -LiteralPath (Join-Path $base $native)).Hash -cne $nativeHash -or
        (Get-FileHash -LiteralPath (Join-Path $base $paint)).Hash -cne $paintHash) {
        throw 'Aircraft identity/configuration changed.'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $base $metadata))) { throw 'Display-name metadata was lost.' }
    $saved = @(Get-ChildItem -LiteralPath $backup -Directory)
    if ($saved.Count -ne 1 -or
        (Get-FileHash -LiteralPath (Join-Path $saved[0].FullName "lovis-livery-dc3\$paint")).Hash -cne $paintHash) {
        throw 'Source backup was not preserved.'
    }
    $manifest = Get-Content -LiteralPath (Join-Path $base 'manifest.json') -Raw | ConvertFrom-Json
    if ($manifest.content_type -ne 'MISC' -or $manifest.creator -ne 'Preserved creator' -or
        $manifest.package_order_hint -ne 'CUSTOM_SIMOBJECTS_PATCH') {
        throw 'Base manifest identity changed.'
    }
    $size = (Get-ChildItem -LiteralPath $base -Recurse -File | Measure-Object Length -Sum).Sum
    if ([long]$manifest.total_package_size -ne $size) { throw 'Incorrect installed package size.' }
    $layout = Get-Content -LiteralPath (Join-Path $base 'layout.json') -Raw | ConvertFrom-Json
    foreach ($entry in $layout.content) {
        $file = Get-Item -LiteralPath (Join-Path $base $entry.path.Replace('/','\'))
        if ($file.Length -ne $entry.size -or $file.LastWriteTimeUtc.ToFileTimeUtc() -ne $entry.date) {
            throw 'Incorrect installed layout metadata.'
        }
    }
    foreach ($scenario in @('duplicate-title','conflicting-file','invalid-layout')) {
        $root = Join-Path $testRoot $scenario
        $candidate = Join-Path $root 'base'
        $source = Join-Path $root 'lovis-livery-dc3'
        New-TestPackage $candidate 'AIRCRAFT' @{
            $native="[FLTSIM.0]`ntitle=`"LoVis DC-3 Classic`"`n"
            $texture='Original texture'
        }
        $title = if ($scenario -eq 'duplicate-title') { 'LoVis DC-3 Classic' } else { 'LoVis DC-3 - New - Classic' }
        $files = @{$paint="[FLTSIM.0]`ntitle=`"$title`"`n"}
        if ($scenario -eq 'conflicting-file') { $files[$texture] = 'Conflicting texture' }
        New-TestPackage $source 'LIVERY' $files
        if ($scenario -eq 'invalid-layout') {
            [IO.File]::AppendAllText((Join-Path $source $paint), 'Changed after layout')
        }
        $before = (Get-FileHash -LiteralPath (Join-Path $candidate 'layout.json')).Hash
        $rejected = $false
        try { & $installer -BasePackagePath $candidate -LiveryPackagePath $source -BackupRoot $backup } catch {
            $rejected = $true
            $expected = switch ($scenario) {
                'duplicate-title' { 'Duplicate aircraft title' }
                'conflicting-file' { 'Conflicting installed asset' }
                'invalid-layout' { 'Invalid layout file' }
            }
            if ($_.Exception.Message -notlike "*$expected*") { throw }
        }
        if (-not $rejected -or -not (Test-Path -LiteralPath $source) -or
            (Get-FileHash -LiteralPath (Join-Path $candidate 'layout.json')).Hash -cne $before) {
            throw "Rejected install changed active packages: $scenario"
        }
    }
    $root = Join-Path $testRoot 'rollback'
    $candidate = Join-Path $root 'base'
    $source = Join-Path $root 'lovis-livery-dc3'
    New-TestPackage $candidate 'AIRCRAFT' @{$native="[FLTSIM.0]`ntitle=`"LoVis DC-3 Classic`"`n"}
    New-TestPackage $source 'LIVERY' @{$paint="[FLTSIM.0]`ntitle=`"LoVis DC-3 - New - Classic`"`n"}
    $before = (Get-FileHash -LiteralPath (Join-Path $candidate 'layout.json')).Hash
    $global:LovisFailActivatedVerification = $true
    $global:LovisActivatedPaintPath = Join-Path $candidate $paint
    function Get-FileHash {
        param($LiteralPath)
        if ($global:LovisFailActivatedVerification -and $LiteralPath -eq $global:LovisActivatedPaintPath) {
            $global:LovisFailActivatedVerification = $false
            throw 'Test activation failure'
        }
        Microsoft.PowerShell.Utility\Get-FileHash -LiteralPath $LiteralPath
    }
    $rejected = $false
    try { & $installer -BasePackagePath $candidate -LiveryPackagePath $source -BackupRoot $backup } catch {
        if ($_.Exception.Message -ne 'Test activation failure') { throw }
        $rejected = $true
    }
    if (-not $rejected -or -not (Test-Path -LiteralPath (Join-Path $source $paint)) -or
        (Get-FileHash -LiteralPath (Join-Path $candidate 'layout.json')).Hash -cne $before) {
        throw 'Failed activation did not restore original packages.'
    }
    Write-Output 'Same-package livery installation tests passed.'
} finally {
    Remove-Item -LiteralPath $testRoot -Recurse -Force
}
