param(
    [Parameter(Mandatory=$true)][string]$DestinationRoot,
    [Parameter(Mandatory=$true)][string]$BackupRoot
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = (Resolve-Path -LiteralPath $DestinationRoot).ProviderPath.TrimEnd('\')
$backupParent = (Resolve-Path -LiteralPath $BackupRoot).ProviderPath.TrimEnd('\')
if ($backupParent.Equals($root, [StringComparison]::OrdinalIgnoreCase) -or
    $backupParent.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The backup directory must be outside the active package directory.'
}
if (@(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue).Count) {
    throw 'Close MSFS before consolidating liveries.'
}
$groups = @{}
$allTitles = @{}
foreach ($airframe in @('dc3','c47')) {
    $target = Join-Path $root "lovis-livery-$airframe"
    if (Test-Path -LiteralPath $target) { throw "Consolidated package already exists: $target" }
    $packages = @(Get-ChildItem -LiteralPath $root -Directory -Filter "lovis-livery-$airframe-*")
    if (-not $packages.Count) { throw "No existing $airframe livery packages were found." }
    $paths = @{}
    foreach ($package in $packages) {
        if ($package.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Linked LoVis packages are not supported: $($package.FullName)"
        }
        $manifestPath = Join-Path $package.FullName 'manifest.json'
        $layoutPath = Join-Path $package.FullName 'layout.json'
        $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
        $layout = Get-Content -LiteralPath $layoutPath -Raw | ConvertFrom-Json
        if ($manifest.content_type -ne 'LIVERY' -or @($manifest.dependencies).Count -ne 0 -or
            $manifest.package_order_hint -ne 'CUSTOM_SIMOBJECTS') {
            throw "Unsupported package manifest: $manifestPath"
        }
        $layoutPaths = @{}
        foreach ($entry in $layout.content) {
            $relative = $entry.path.Replace('/','\')
            if (-not $relative -or [IO.Path]::IsPathRooted($relative) -or
                $relative -match '(^|\\)\.\.(\\|$)' -or $layoutPaths.ContainsKey($relative)) {
                throw "Invalid or duplicate layout path in $layoutPath"
            }
            $file = Get-Item -LiteralPath (Join-Path $package.FullName $relative)
            if ($file.PSIsContainer -or $file.Length -ne [long]$entry.size) {
                throw "Invalid layout file: $($file.FullName)"
            }
            $layoutPaths[$relative] = $true
        }
        foreach ($item in Get-ChildItem -LiteralPath $package.FullName -Recurse -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "Linked package assets are not supported: $($item.FullName)"
            }
            if ($item.PSIsContainer) { continue }
            $relative = $item.FullName.Substring($package.FullName.Length + 1)
            if ($relative -in @('manifest.json','layout.json')) { continue }
            if (-not $layoutPaths.ContainsKey($relative)) { throw "File missing from layout: $($item.FullName)" }
            if ($paths.ContainsKey($relative)) { throw "Duplicate output path: $relative" }
            $paths[$relative] = $item.FullName
            if ($item.Name -ieq 'aircraft.cfg') {
                foreach ($line in [IO.File]::ReadAllLines($item.FullName)) {
                    if ($line -match '^\s*title\s*=\s*"([^"]+)"') {
                        $title = $Matches[1]
                        if ($allTitles.ContainsKey($title)) { throw "Duplicate aircraft title: $title" }
                        $allTitles[$title] = $true
                    }
                }
            }
        }
    }
    $groups[$airframe] = [pscustomobject]@{ Target=$target; Packages=$packages; Paths=$paths }
}

$backup = Join-Path $backupParent ('lovis-liveries-backup-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup | Out-Null
$staging = @()
try {
    foreach ($airframe in @('dc3','c47')) {
        $group = $groups[$airframe]
        $stage = Join-Path $root ('.lovis-consolidate-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $stage | Out-Null
        $staging += $stage
        foreach ($relative in $group.Paths.Keys) {
            $file = Join-Path $stage $relative
            New-Item -ItemType Directory -Path (Split-Path $file -Parent) -Force | Out-Null
            Copy-Item -LiteralPath $group.Paths[$relative] -Destination $file
            if ((Get-FileHash -LiteralPath $file).Hash -ne (Get-FileHash -LiteralPath $group.Paths[$relative]).Hash) {
                throw "Failed to verify consolidated file: $relative"
            }
        }
        $entries = @(Get-ChildItem -LiteralPath $stage -Recurse -File | Sort-Object FullName | ForEach-Object {
            [ordered]@{ path=$_.FullName.Substring($stage.Length + 1).Replace('\','/')
                size=[long]$_.Length; date=$_.LastWriteTimeUtc.ToFileTimeUtc() }
        })
        $manifest = [ordered]@{
            dependencies=@(); content_type='LIVERY'; title="LoVis $($airframe.ToUpperInvariant()) Liveries"
            manufacturer='Douglas'; creator='LoVis import'; package_version='1.0.0'
            minimum_game_version='1.0.0'; package_order_hint='CUSTOM_SIMOBJECTS'
            release_notes=@{ neutral=@{ LastUpdate=''; OlderHistory='' } }
            total_package_size='00000000000000000000'
        }
        $encoding = New-Object Text.UTF8Encoding($false)
        [IO.File]::WriteAllText((Join-Path $stage 'layout.json'), ((@{content=$entries} | ConvertTo-Json -Depth 6) + "`n"), $encoding)
        [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), (($manifest | ConvertTo-Json -Depth 6) + "`n"), $encoding)
        $total = [long](Get-ChildItem -LiteralPath $stage -Recurse -File | Measure-Object Length -Sum).Sum
        $manifest.total_package_size = $total.ToString('D20')
        [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), (($manifest | ConvertTo-Json -Depth 6) + "`n"), $encoding)
        $group | Add-Member -NotePropertyName Stage -NotePropertyValue $stage
    }
    foreach ($airframe in @('dc3','c47')) {
        foreach ($package in $groups[$airframe].Packages) {
            Copy-Item -LiteralPath $package.FullName -Destination (Join-Path $backup $package.Name) -Recurse
            foreach ($file in Get-ChildItem -LiteralPath $package.FullName -Recurse -File) {
                $relative = $file.FullName.Substring($package.FullName.Length + 1)
                $copy = Join-Path (Join-Path $backup $package.Name) $relative
                if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $copy).Hash) {
                    throw "Failed to verify backup: $($file.FullName)"
                }
            }
        }
    }
    foreach ($airframe in @('dc3','c47')) {
        Move-Item -LiteralPath $groups[$airframe].Stage -Destination $groups[$airframe].Target
    }
    foreach ($airframe in @('dc3','c47')) {
        $group = $groups[$airframe]
        foreach ($relative in $group.Paths.Keys) {
            if ((Get-FileHash -LiteralPath (Join-Path $group.Target $relative)).Hash -ne
                (Get-FileHash -LiteralPath $group.Paths[$relative]).Hash) {
                throw "Installed package verification failed: $relative"
            }
        }
    }
    foreach ($airframe in @('dc3','c47')) {
        foreach ($package in $groups[$airframe].Packages) {
            Remove-Item -LiteralPath $package.FullName -Recurse -Force
        }
    }
    Write-Output "Consolidated $($groups.dc3.Packages.Count) DC-3 and $($groups.c47.Packages.Count) C-47 packages. Backup: $backup"
} finally {
    foreach ($stage in $staging) {
        if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    }
}
