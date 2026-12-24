param(
    [Parameter(Mandatory=$true)][string]$BasePackagePath,
    [Parameter(Mandatory=$true)][string[]]$LiveryPackagePath,
    [Parameter(Mandatory=$true)][string]$BackupRoot
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'Livery-Common.ps1')

function Assert-MsfsClosed {
    if (@(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue).Count) {
        throw 'Close MSFS before installing liveries into the LoVis aircraft package.'
    }
}
Assert-MsfsClosed
$base = (Resolve-Path -LiteralPath $BasePackagePath).ProviderPath.TrimEnd('\')
$backupParent = (Resolve-Path -LiteralPath $BackupRoot).ProviderPath.TrimEnd('\')
$sources = @($LiveryPackagePath | ForEach-Object { (Resolve-Path -LiteralPath $_).ProviderPath.TrimEnd('\') })
$roots = @($base, $backupParent) + $sources
foreach ($left in $roots) {
    foreach ($right in $roots) {
        if ($left -cne $right -and $left.StartsWith($right + '\', [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Base, livery and backup directories must not contain one another.'
        }
    }
}
if (@($roots | Select-Object -Unique).Count -ne $roots.Count) {
    throw 'Base, livery and backup directories must be distinct.'
}
if (-not (Test-Path -LiteralPath (Join-Path $base 'SimObjects\Airplanes\lovis-dc3\aircraft.cfg') -PathType Leaf)) {
    throw 'The base package must contain the standalone LoVis DC-3.'
}
$manifest = Get-Content -LiteralPath (Join-Path $base 'manifest.json') -Raw | ConvertFrom-Json
if ($manifest.content_type -ne 'AIRCRAFT' -and
    -not ($manifest.content_type -eq 'MISC' -and $manifest.package_order_hint -eq 'CUSTOM_SIMOBJECTS_PATCH')) {
    throw 'The base manifest must be an aircraft package or the LoVis SimObject patch package.'
}
$baseFiles = Read-PackageFiles $base
$merged = @{}
foreach ($relative in $baseFiles.Keys) { $merged[$relative] = $baseFiles[$relative] }
$packages = @{}
$titles = @{}
$imported = 0
foreach ($package in @($base) + $sources) {
    $files = if ($package -eq $base) { $baseFiles } else { Read-PackageFiles $package }
    if ($package -ne $base) {
        $name = Split-Path $package -Leaf
        if ($name -notmatch '^lovis-livery-(dc3|c47)$' -or $packages.ContainsKey($name)) {
            throw "Expected one consolidated LoVis livery package per airframe: $package"
        }
        $sourceManifest = Get-Content -LiteralPath (Join-Path $package 'manifest.json') -Raw | ConvertFrom-Json
        if ($sourceManifest.content_type -ne 'LIVERY') { throw "Not a livery package: $package" }
        $packages[$name] = [pscustomobject]@{Path=$package; Files=$files}
        foreach ($relative in $files.Keys) {
            if ($relative -in @('manifest.json','layout.json')) { continue }
            if ($relative -notmatch '^SimObjects\\Airplanes\\lovis-paint-[^\\]+\\' -and
                $relative -notmatch '^html_ui\\efb_ui\\efb_apps\\LovisDC3Logbook\\Liveries\\[^\\]+\.json$') {
                throw "Unexpected imported asset: $package - $relative"
            }
            if ($merged.ContainsKey($relative)) {
                if ($merged[$relative].Hash -cne $files[$relative].Hash) {
                    throw "Conflicting installed asset: $relative"
                }
            } else { $merged[$relative] = $files[$relative] }
        }
    }
    foreach ($relative in $files.Keys | Where-Object { (Split-Path $_ -Leaf) -ieq 'aircraft.cfg' }) {
        $matches = [regex]::Matches([IO.File]::ReadAllText($files[$relative].Path), '(?im)^\s*title\s*=\s*"([^"]+)"')
        if (-not $matches.Count) { throw "Aircraft configuration has no titles: $($files[$relative].Path)" }
        foreach ($match in $matches) {
            $title = $match.Groups[1].Value
            if ($titles.ContainsKey($title)) { throw "Duplicate aircraft title: $title" }
            $titles[$title] = $true
            if ($package -ne $base) { $imported++ }
        }
    }
}
$backup = Join-Path $backupParent ('lovis-same-package-backup-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path (Split-Path $base -Parent) ('.lovis-livery-stage-' + [guid]::NewGuid().ToString('N'))
$rollback = Join-Path (Split-Path $base -Parent) ('.lovis-livery-rollback-' + [guid]::NewGuid().ToString('N'))
$failed = Join-Path (Split-Path $base -Parent) ('.lovis-livery-failed-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup,$stage | Out-Null
try {
    Copy-Item -LiteralPath $base -Destination (Join-Path $backup 'base') -Recurse
    Verify-Files $baseFiles (Join-Path $backup 'base')
    foreach ($name in $packages.Keys) {
        Copy-Item -LiteralPath $packages[$name].Path -Destination (Join-Path $backup $name) -Recurse
        Verify-Files $packages[$name].Files (Join-Path $backup $name)
    }
    foreach ($relative in $merged.Keys) {
        $destination = Join-Path $stage $relative
        New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
        Copy-Item -LiteralPath $merged[$relative].Path -Destination $destination
    }
    Verify-Files $merged $stage
    $entries = @(Get-ChildItem -LiteralPath $stage -Recurse -File |
        Where-Object { $_.Name -notin @('manifest.json','layout.json') } | Sort-Object FullName |
        ForEach-Object { [ordered]@{
            path=$_.FullName.Substring($stage.Length + 1).Replace('\','/')
            size=[long]$_.Length; date=$_.LastWriteTimeUtc.ToFileTimeUtc()
        } })
    $encoding = New-Object Text.UTF8Encoding($false)
    [IO.File]::WriteAllText((Join-Path $stage 'layout.json'), ((@{content=$entries} | ConvertTo-Json -Depth 8) + "`n"), $encoding)
    $manifest | Add-Member -MemberType NoteProperty -Name total_package_size -Value '00000000000000000000' -Force
    [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), (($manifest | ConvertTo-Json -Depth 12) + "`n"), $encoding)
    $total = [long](Get-ChildItem -LiteralPath $stage -Recurse -File | Measure-Object Length -Sum).Sum
    $manifest.total_package_size = $total.ToString('D20')
    [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), (($manifest | ConvertTo-Json -Depth 12) + "`n"), $encoding)
    $expected = Read-PackageFiles $stage
    foreach ($entry in $entries) {
        if ((Get-Item -LiteralPath (Join-Path $stage $entry.path.Replace('/','\'))).LastWriteTimeUtc.ToFileTimeUtc() -ne $entry.date) {
            throw "Staged layout date mismatch: $($entry.path)"
        }
    }
    Assert-MsfsClosed
    Verify-Files $baseFiles $base
    foreach ($name in $packages.Keys) { Verify-Files $packages[$name].Files $packages[$name].Path }
    [IO.Directory]::Move($base, $rollback)
    try {
        [IO.Directory]::Move($stage, $base)
        Verify-Files $expected $base
        foreach ($name in $packages.Keys) {
            Remove-Item -LiteralPath $packages[$name].Path -Recurse -Force
        }
    } catch {
        $failure = $_
        if (Test-Path -LiteralPath $base) { [IO.Directory]::Move($base, $failed) }
        [IO.Directory]::Move($rollback, $base)
        Verify-Files $baseFiles $base
        foreach ($name in $packages.Keys) {
            $source = $packages[$name].Path
            New-Item -ItemType Directory -Path $source -Force | Out-Null
            Get-ChildItem -LiteralPath (Join-Path $backup $name) -Force | Copy-Item -Destination $source -Recurse -Force
            Verify-Files $packages[$name].Files $source
        }
        throw $failure
    }
    Remove-Item -LiteralPath $rollback -Recurse -Force
    Write-Output "Installed $imported paint registrations in $base; all $($titles.Count) aircraft titles preserved. Backup: $backup"
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
