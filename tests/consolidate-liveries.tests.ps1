$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$script = Join-Path $PSScriptRoot '..\Livery Importer\Consolidate-LovisLiveries.ps1'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('lovis-merge-test-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
try {
    $output = Join-Path $testRoot 'community'
    $backup = Join-Path $testRoot 'backup'
    New-Item -ItemType Directory -Path $output,$backup | Out-Null
    function New-TestPackage([string]$name, [string]$container, [string]$title) {
        $package = Join-Path $output $name
        $aircraft = Join-Path $package ("SimObjects\Airplanes\" + $container)
        New-Item -ItemType Directory -Path $aircraft -Force | Out-Null
        [IO.File]::WriteAllText((Join-Path $aircraft 'aircraft.cfg'), "[FLTSIM.0]`ntitle=`"$title`"`n")
        $manifest = @{content_type='LIVERY';dependencies=@();package_order_hint='CUSTOM_SIMOBJECTS'}
        [IO.File]::WriteAllText((Join-Path $package 'manifest.json'), ($manifest | ConvertTo-Json))
        $file = Get-Item -LiteralPath (Join-Path $aircraft 'aircraft.cfg')
        $entry = @{path=$file.FullName.Substring($package.Length+1).Replace('\','/');size=$file.Length;date=$file.LastWriteTimeUtc.ToFileTimeUtc()}
        [IO.File]::WriteAllText((Join-Path $package 'layout.json'), (@{content=@($entry)} | ConvertTo-Json -Depth 4))
    }
    New-TestPackage 'lovis-livery-dc3-first' 'first' 'LoVis DC-3 - First - Classic'
    New-TestPackage 'lovis-livery-dc3-second' 'second' 'LoVis DC-3 - Second - Classic'
    New-TestPackage 'lovis-livery-c47-third' 'third' 'LoVis C-47 - Third - Classic'
    $before = (Get-FileHash -LiteralPath (Join-Path $output 'lovis-livery-dc3-first\SimObjects\Airplanes\first\aircraft.cfg')).Hash
    & $script -DestinationRoot $output -BackupRoot $backup | Out-Null
    $dirs = @(Get-ChildItem -LiteralPath $output -Directory | Select-Object -ExpandProperty Name | Sort-Object)
    if (($dirs -join ',') -ne 'lovis-livery-c47,lovis-livery-dc3') { throw 'Expected exactly two output packages.' }
    $moved = Join-Path $output 'lovis-livery-dc3\SimObjects\Airplanes\first\aircraft.cfg'
    if ((Get-FileHash -LiteralPath $moved).Hash -ne $before) { throw 'Consolidated aircraft changed.' }
    $saved = @(Get-ChildItem -LiteralPath $backup -Directory)
    if ($saved.Count -ne 1 -or -not (Test-Path -LiteralPath (Join-Path $saved[0].FullName 'lovis-livery-dc3-first\manifest.json'))) {
        throw 'Original packages were not backed up.'
    }
    foreach ($package in Get-ChildItem -LiteralPath $output -Directory) {
        $layout = Get-Content -LiteralPath (Join-Path $package.FullName 'layout.json') -Raw | ConvertFrom-Json
        foreach ($entry in $layout.content) {
            $file = Get-Item -LiteralPath (Join-Path $package.FullName $entry.path.Replace('/','\'))
            if ($file.Length -ne $entry.size) { throw 'Incorrect consolidated layout.' }
        }
        $manifest = Get-Content -LiteralPath (Join-Path $package.FullName 'manifest.json') -Raw | ConvertFrom-Json
        $size = (Get-ChildItem -LiteralPath $package.FullName -Recurse -File | Measure-Object Length -Sum).Sum
        if ([long]$manifest.total_package_size -ne $size) { throw 'Incorrect consolidated package size.' }
    }
    $collisionRoot = Join-Path $testRoot 'collision'
    New-Item -ItemType Directory -Path $collisionRoot | Out-Null
    $output = $collisionRoot
    New-TestPackage 'lovis-livery-dc3-first' 'same' 'LoVis DC-3 - First - Classic'
    New-TestPackage 'lovis-livery-dc3-second' 'same' 'LoVis DC-3 - Second - Classic'
    New-TestPackage 'lovis-livery-c47-third' 'third' 'LoVis C-47 - Third - Classic'
    $rejected = $false
    try { & $script -DestinationRoot $output -BackupRoot $backup | Out-Null } catch { $rejected = $true }
    if (-not $rejected -or @(Get-ChildItem -LiteralPath $output -Directory).Count -ne 3) {
        throw 'Conflicting paths must be rejected before altering source packages.'
    }
    Write-Output 'Livery consolidation tests passed.'
} finally {
    if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
