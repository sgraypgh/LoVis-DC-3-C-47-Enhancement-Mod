$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.Drawing
$script = Join-Path $PSScriptRoot '..\Livery Importer\Install-DefaultLiveryThumbnails.ps1'
$root = Join-Path ([IO.Path]::GetTempPath()) ('lovis-default-thumbnails-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
function Get-Process { param($Name, $ErrorAction) }
try {
    $vfs = Join-Path $root 'vfs'
    $stage = Join-Path $root 'staged'
    $base = Join-Path $root 'base'
    $backup = Join-Path $root 'backup'
    New-Item -ItemType Directory -Path $vfs,$base,$backup | Out-Null
    $sources = @(
        'douglas-dc3\texture.white','douglas-dc3\texture.metal',
        'douglas-dc3-livery-bluestripe\texture.bluestripe','douglas-dc3-livery-dcdirect\texture.dcdirect',
        'douglas-dc3-livery-emerald\texture.emerald','douglas-dc3-livery-oledusty\texture.oledusty',
        'douglas-dc3-livery-plmetal\texture.plmetal','douglas-dc3-livery-redyellow\texture.redyellow',
        'douglas-dc3-livery-worldtravel\texture.worldtravel'
    )
    $targets = @(
        'lovis-paint-default-white','lovis-paint-default-pure-metal','lovis-paint-default-blue-stripe',
        'lovis-paint-default-dc-direct','lovis-paint-default-emerald-harbor','lovis-paint-default-ole-dusty',
        'lovis-paint-default-metal','lovis-paint-default-red-yellow','lovis-paint-default-world-travel','lovis-dc3',
        'lovis-dc3-cargo','lovis-dc3-21-seat','lovis-dc3-28-seat','lovis-dc3-sleeper',
        'lovis-c47','lovis-c47-cargo','lovis-c47-troop'
    )
    foreach ($source in $sources) {
        $folder = Join-Path $vfs $source
        New-Item -ItemType Directory -Path $folder -Force | Out-Null
        $image = New-Object Drawing.Bitmap(2, 2)
        try {
            if ($source -like '*oledusty*') { $image.SetPixel(0, 0, [Drawing.Color]::Red) }
            if ($source -like '*plmetal*') { $image.SetPixel(0, 0, [Drawing.Color]::Blue) }
            if ($source -eq 'douglas-dc3\texture.metal') {
                $image.Save((Join-Path $folder 'thumbnail.jpg'), [Drawing.Imaging.ImageFormat]::Jpeg)
            } else {
                $image.Save((Join-Path $folder 'thumbnail.png'), [Drawing.Imaging.ImageFormat]::Png)
            }
        } finally { $image.Dispose() }
    }
    & $script -Action Stage -StagingPath $stage -VfsAirplanesPath $vfs
    if (@(Get-ChildItem -LiteralPath $stage -Recurse -File).Count -ne $targets.Count * 3) { throw 'Incorrect staged thumbnail count.' }
    foreach ($pair in @(
        @('lovis-c47','lovis-paint-default-ole-dusty'),
        @('lovis-c47-cargo','lovis-paint-default-ole-dusty'),
        @('lovis-c47-troop','lovis-paint-default-ole-dusty'),
        @('lovis-dc3-cargo','lovis-paint-default-metal'),
        @('lovis-dc3-21-seat','lovis-paint-default-metal'),
        @('lovis-dc3-28-seat','lovis-paint-default-metal'),
        @('lovis-dc3-sleeper','lovis-paint-default-metal')
    )) {
        $left = Join-Path $stage "SimObjects\Airplanes\$($pair[0])\texture.Lovis\thumbnail.png"
        $right = Join-Path $stage "SimObjects\Airplanes\$($pair[1])\texture.Lovis\thumbnail.png"
        if ((Get-FileHash -LiteralPath $left).Hash -cne (Get-FileHash -LiteralPath $right).Hash) {
            throw "Incorrect paint preview for $($pair[0])"
        }
    }
    foreach ($target in $targets) {
        $dir = Join-Path $base "SimObjects\Airplanes\$target\texture.Lovis"
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        [IO.File]::WriteAllText((Join-Path $dir 'texture.cfg'), '[fltsim]')
    }
    $import = Join-Path $base 'SimObjects\Airplanes\lovis-paint-imported\aircraft.cfg'
    New-Item -ItemType Directory -Path (Split-Path -Parent $import) -Force | Out-Null
    [IO.File]::WriteAllText($import, 'Existing imported livery')
    $before = (Get-FileHash -LiteralPath $import).Hash
    [IO.File]::WriteAllText((Join-Path $base 'manifest.json'), '{"content_type":"MISC"}')
    $entries = @(Get-ChildItem -LiteralPath $base -Recurse -File | Where-Object { $_.Name -ne 'manifest.json' } |
        ForEach-Object { @{path=$_.FullName.Substring($base.Length+1).Replace('\','/');size=$_.Length;date=$_.LastWriteTimeUtc.ToFileTimeUtc()} })
    [IO.File]::WriteAllText((Join-Path $base 'layout.json'), (@{content=$entries} | ConvertTo-Json -Depth 6))
    & $script -Action Install -StagingPath $stage -BasePackagePath $base -BackupRoot $backup
    if ((Get-FileHash -LiteralPath $import).Hash -cne $before) { throw 'Existing imported livery changed.' }
    $layout = Get-Content -LiteralPath (Join-Path $base 'layout.json') -Raw | ConvertFrom-Json
    if (@($layout.content).Count -ne $entries.Count + $targets.Count * 3) { throw 'Installed layout lost files.' }
    & $script -Action Install -StagingPath $stage -BasePackagePath $base -BackupRoot $backup
    $conflict = Join-Path $base 'SimObjects\Airplanes\lovis-paint-default-white\texture.Lovis\thumbnail.png'
    $bytes = [IO.File]::ReadAllBytes($conflict)
    $bytes[0] = $bytes[0] -bxor 1
    [IO.File]::WriteAllBytes($conflict, $bytes)
    $beforeLayout = (Get-FileHash -LiteralPath (Join-Path $base 'layout.json')).Hash
    $rejected = $false
    try { & $script -Action Install -StagingPath $stage -BasePackagePath $base -BackupRoot $backup } catch {
        if ($_.Exception.Message -notlike '*refusing to overwrite*') { throw }
        $rejected = $true
    }
    if (-not $rejected -or (Get-FileHash -LiteralPath (Join-Path $base 'layout.json')).Hash -cne $beforeLayout) {
        throw 'Conflicting installed thumbnail was not rejected safely.'
    }
    Write-Output 'Default thumbnail staging and installation tests passed.'
} finally {
    Remove-Item -LiteralPath $root -Recurse -Force
}
