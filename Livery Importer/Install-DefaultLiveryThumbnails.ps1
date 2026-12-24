param(
    [Parameter(Mandatory=$true)][ValidateSet('Stage','Install')][string]$Action,
    [Parameter(Mandatory=$true)][string]$StagingPath,
    [string]$VfsAirplanesPath = (Join-Path $env:LOCALAPPDATA 'Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalState\VFSProjection\simobjects\airplanes'),
    [string]$BasePackagePath,
    [string]$BackupRoot
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.Drawing

$paints = @(
    @{ Target='lovis-paint-default-white'; Source='douglas-dc3\texture.white' },
    @{ Target='lovis-paint-default-pure-metal'; Source='douglas-dc3\texture.metal' },
    @{ Target='lovis-paint-default-blue-stripe'; Source='douglas-dc3-livery-bluestripe\texture.bluestripe' },
    @{ Target='lovis-paint-default-dc-direct'; Source='douglas-dc3-livery-dcdirect\texture.dcdirect' },
    @{ Target='lovis-paint-default-emerald-harbor'; Source='douglas-dc3-livery-emerald\texture.emerald' },
    @{ Target='lovis-paint-default-ole-dusty'; Source='douglas-dc3-livery-oledusty\texture.oledusty' },
    @{ Target='lovis-paint-default-metal'; Source='douglas-dc3-livery-plmetal\texture.plmetal' },
    @{ Target='lovis-paint-default-red-yellow'; Source='douglas-dc3-livery-redyellow\texture.redyellow' },
    @{ Target='lovis-paint-default-world-travel'; Source='douglas-dc3-livery-worldtravel\texture.worldtravel' },
    @{ Target='lovis-dc3'; Source='douglas-dc3-livery-plmetal\texture.plmetal' },
    @{ Target='lovis-dc3-cargo'; Source='douglas-dc3-livery-plmetal\texture.plmetal' },
    @{ Target='lovis-dc3-21-seat'; Source='douglas-dc3-livery-plmetal\texture.plmetal' },
    @{ Target='lovis-dc3-28-seat'; Source='douglas-dc3-livery-plmetal\texture.plmetal' },
    @{ Target='lovis-dc3-sleeper'; Source='douglas-dc3-livery-plmetal\texture.plmetal' },
    @{ Target='lovis-c47'; Source='douglas-dc3-livery-oledusty\texture.oledusty' },
    @{ Target='lovis-c47-cargo'; Source='douglas-dc3-livery-oledusty\texture.oledusty' },
    @{ Target='lovis-c47-troop'; Source='douglas-dc3-livery-oledusty\texture.oledusty' }
)
$names = @('thumbnail.png','thumbnail_button.png','thumbnail_side.png')
function Assert-Closed {
    if (@(Get-Process -Name FlightSimulator,FlightSimulator2024 -ErrorAction SilentlyContinue).Count) {
        throw 'Close MSFS before installing staged thumbnails.'
    }
}
function Assert-Image([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    try {
        $image = [Drawing.Image]::FromStream($stream)
        try {
            if ($image.Width -lt 1 -or $image.Height -lt 1) { throw "Invalid thumbnail: $Path" }
        } finally { $image.Dispose() }
    } finally { $stream.Dispose() }
}
function Copy-Stream([string]$Source, [string]$Destination) {
    $inputStream = [IO.File]::OpenRead($Source)
    try {
        $createdFile = $false
        try {
            $outputStream = [IO.File]::Open($Destination, [IO.FileMode]::CreateNew)
            $createdFile = $true
            try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
        } catch {
            if ($createdFile) { Remove-Item -LiteralPath $Destination -Force }
            throw
        }
    } finally { $inputStream.Dispose() }
}
function Relative([string]$Name, [string]$File) {
    return "SimObjects\Airplanes\$Name\texture.Lovis\$File"
}
if ($Action -eq 'Stage') {
    $vfs = (Resolve-Path -LiteralPath $VfsAirplanesPath).ProviderPath
    if (Test-Path -LiteralPath $StagingPath) { throw "Staging path already exists: $StagingPath" }
    $parent = (Resolve-Path -LiteralPath (Split-Path -Parent $StagingPath)).ProviderPath
    $stage = Join-Path $parent (Split-Path -Leaf $StagingPath)
    if ($stage.StartsWith($vfs.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Staging must be outside the source VFS.'
    }
    New-Item -ItemType Directory -Path $stage | Out-Null
    foreach ($paint in $paints) {
        $source = Join-Path $vfs $paint.Source
        $main = Join-Path $source 'thumbnail.png'
        $jpg = Join-Path $source 'thumbnail.jpg'
        if (-not (Test-Path -LiteralPath $main -PathType Leaf) -and
            -not (Test-Path -LiteralPath $jpg -PathType Leaf)) {
            throw "Original thumbnail unavailable in the active VFS: $source"
        }
        $dest = Join-Path $stage (Relative $paint.Target 'thumbnail.png')
        New-Item -ItemType Directory -Path (Split-Path -Parent $dest) -Force | Out-Null
        if (Test-Path -LiteralPath $main -PathType Leaf) {
            Copy-Stream $main $dest
        } else {
            $stream = [IO.File]::OpenRead($jpg)
            try {
                $image = [Drawing.Image]::FromStream($stream)
                try { $image.Save($dest, [Drawing.Imaging.ImageFormat]::Png) }
                finally { $image.Dispose() }
            } finally { $stream.Dispose() }
        }
        Assert-Image $dest
        foreach ($name in $names[1..2]) {
            $original = Join-Path $source $name
            $output = Join-Path (Split-Path -Parent $dest) $name
            if (Test-Path -LiteralPath $original -PathType Leaf) {
                Copy-Stream $original $output
            } else {
                Copy-Item -LiteralPath $dest -Destination $output
            }
            Assert-Image $output
        }
    }
    Write-Output "Staged $($paints.Count * $names.Count) thumbnails at $stage. Close MSFS before installation."
    return
}

Assert-Closed
if (-not $BasePackagePath -or -not $BackupRoot) { throw 'Install requires BasePackagePath and BackupRoot.' }
$stage = (Resolve-Path -LiteralPath $StagingPath).ProviderPath.TrimEnd('\')
$base = (Resolve-Path -LiteralPath $BasePackagePath).ProviderPath.TrimEnd('\')
$backupParent = (Resolve-Path -LiteralPath $BackupRoot).ProviderPath.TrimEnd('\')
foreach ($left in @($stage,$base,$backupParent)) {
    foreach ($right in @($stage,$base,$backupParent)) {
        if ($left -ine $right -and $left.StartsWith($right + '\', [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Stage, base and backup directories must not contain one another.'
        }
    }
}
if (@(@($stage,$base,$backupParent) | Select-Object -Unique).Count -ne 3) {
    throw 'Stage, base and backup directories must be distinct.'
}
$expected = @{}
foreach ($paint in $paints) {
    foreach ($name in $names) {
        $relative = Relative $paint.Target $name
        $file = Join-Path $stage $relative
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing staged thumbnail: $relative" }
        Assert-Image $file
        $expected[$relative] = (Get-FileHash -LiteralPath $file).Hash
    }
}
foreach ($item in Get-ChildItem -LiteralPath $stage -Recurse -Force) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked staged asset: $($item.FullName)" }
    if (-not $item.PSIsContainer -and -not $expected.ContainsKey($item.FullName.Substring($stage.Length + 1))) {
        throw "Unexpected staged file: $($item.FullName)"
    }
}
$layoutPath = Join-Path $base 'layout.json'
$layoutHash = (Get-FileHash -LiteralPath $layoutPath).Hash
$layout = Get-Content -LiteralPath $layoutPath -Raw | ConvertFrom-Json
$listed = @{}
foreach ($entry in $layout.content) {
    $relative = $entry.path.Replace('/','\')
    if (-not $relative -or [IO.Path]::IsPathRooted($relative) -or
        $relative -match '(^|\\)\.\.(\\|$)' -or
        $listed.ContainsKey($relative) -or $relative -in @('layout.json','manifest.json')) {
        throw "Duplicate or invalid installed layout entry: $relative"
    }
    $item = Get-Item -LiteralPath (Join-Path $base $relative)
    if ($item.PSIsContainer -or $item.Length -ne [long]$entry.size) { throw "Invalid installed file: $relative" }
    $listed[$relative] = $true
}
foreach ($item in Get-ChildItem -LiteralPath $base -Recurse -Force) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked installed asset: $($item.FullName)" }
    if ($item.PSIsContainer) { continue }
    $relative = $item.FullName.Substring($base.Length + 1)
    if ($relative -notin @('layout.json','manifest.json') -and -not $listed.ContainsKey($relative)) {
        throw "Installed file missing from layout: $relative"
    }
}
foreach ($relative in $expected.Keys) {
    $destination = Join-Path $base $relative
    if (-not (Test-Path -LiteralPath (Split-Path -Parent $destination) -PathType Container)) {
        throw "Missing installed LoVis texture folder: $relative"
    }
    if ((Test-Path -LiteralPath $destination) -and
        (Get-FileHash -LiteralPath $destination).Hash -cne $expected[$relative]) {
        throw "Existing thumbnail differs; refusing to overwrite: $relative"
    }
}
$backup = Join-Path $backupParent ('lovis-thumbnail-backup-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item -LiteralPath $layoutPath -Destination (Join-Path $backup 'layout.json')
if ((Get-FileHash -LiteralPath (Join-Path $backup 'layout.json')).Hash -cne $layoutHash) {
    throw 'Layout backup verification failed.'
}
$created = New-Object System.Collections.Generic.List[string]
$layoutChanged = $false
try {
    Assert-Closed
    if ((Get-FileHash -LiteralPath $layoutPath).Hash -cne $layoutHash) { throw 'Installed layout changed during preparation.' }
    foreach ($relative in $expected.Keys) {
        $source = Join-Path $stage $relative
        if ((Get-FileHash -LiteralPath $source).Hash -cne $expected[$relative]) { throw "Staged file changed: $relative" }
        $destination = Join-Path $base $relative
        if (Test-Path -LiteralPath $destination) {
            if ((Get-FileHash -LiteralPath $destination).Hash -cne $expected[$relative]) {
                throw "Existing thumbnail changed: $relative"
            }
            continue
        }
        Copy-Stream $source $destination
        $created.Add($destination)
        if ((Get-FileHash -LiteralPath $destination).Hash -cne $expected[$relative]) {
            throw "Installed thumbnail mismatch: $relative"
        }
    }
    $entries = @(Get-ChildItem -LiteralPath $base -Recurse -File -Force |
        Where-Object { $_.FullName.Substring($base.Length + 1) -notin @('layout.json','manifest.json') } |
        Sort-Object FullName | ForEach-Object {
            [ordered]@{path=$_.FullName.Substring($base.Length + 1).Replace('\','/');size=[long]$_.Length;date=$_.LastWriteTimeUtc.ToFileTimeUtc()}
        })
    $layoutChanged = $true
    [IO.File]::WriteAllText($layoutPath, ((@{content=$entries} | ConvertTo-Json -Depth 8) + "`n"),
        (New-Object Text.UTF8Encoding($false)))
    $result = Get-Content -LiteralPath $layoutPath -Raw | ConvertFrom-Json
    if (@($result.content).Count -ne $listed.Count + $created.Count) { throw 'Installed layout count mismatch.' }
    foreach ($entry in $result.content) {
        $item = Get-Item -LiteralPath (Join-Path $base $entry.path.Replace('/','\'))
        if ($item.Length -ne [long]$entry.size -or $item.LastWriteTimeUtc.ToFileTimeUtc() -ne [long]$entry.date) {
            throw "Installed layout metadata mismatch: $($entry.path)"
        }
    }
    Write-Output "Installed $($created.Count) thumbnails; preserved existing files. Layout backup: $backup"
} catch {
    foreach ($file in $created) { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force } }
    if ($layoutChanged) { Copy-Item -LiteralPath (Join-Path $backup 'layout.json') -Destination $layoutPath -Force }
    throw
}
