$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$importer = Join-Path $PSScriptRoot '..\Import-LovisLivery.ps1'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('lovis-import-test-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
try {
    $source = Join-Path $testRoot 'source'
    $output = Join-Path $testRoot 'output'
    $airplane = Join-Path $source 'SimObjects\Airplanes\paint'
    $texture = Join-Path $airplane 'texture.paint'
    $shared = Join-Path $source 'SimObjects\Airplanes\other\texture.shared'
    New-Item -ItemType Directory -Path $texture,$shared,$output -Force | Out-Null
    @'
[VERSION]
major=1
[VARIATION]
base_container="..\douglas-dc3"
[FLTSIM.0]
title="Test paint classic"
model="cargostd"
texture="paint"
ui_variation="Test paint Classic"
ui_type="TT:AIRCRAFT.UI_MODEL_MOD"
[FLTSIM.1]
title="Test paint retrofit"
model="cargostd"
texture="paint"
ui_variation="Test paint Retrofit"
'@ | Set-Content -LiteralPath (Join-Path $airplane 'aircraft.cfg') -Encoding UTF8
    @'
[fltsim]
fallback.1=..\..\other\texture.shared
fallback.2=..\..\douglas-dc3\texture
'@ | Set-Content -LiteralPath (Join-Path $texture 'texture.cfg') -Encoding UTF8
    [IO.File]::WriteAllBytes((Join-Path $texture 'paint.KTX2'), [byte[]](1,2,3))
    [IO.File]::WriteAllText((Join-Path $texture 'paint.KTX2.json'), '{}')
    [IO.File]::WriteAllBytes((Join-Path $texture 'thumbnail.png'), [byte[]](5,6,7))
    [IO.File]::WriteAllBytes((Join-Path $texture 'thumbnail_side.png'), [byte[]](8,9))
    [IO.File]::WriteAllText((Join-Path $texture 'not-a-texture.gltf'), 'not copied')
    [IO.File]::WriteAllBytes((Join-Path $shared 'shared.dds'), [byte[]](4,5))
    $before = (Get-FileHash -LiteralPath (Join-Path $airplane 'aircraft.cfg')).Hash
    & $importer -LiveryPath $source -DestinationRoot $output -Airframe DC3 | Out-Null
    if ((Get-FileHash -LiteralPath (Join-Path $airplane 'aircraft.cfg')).Hash -ne $before) {
        throw 'Importer modified the source aircraft.cfg.'
    }
    $package = @(Get-ChildItem -LiteralPath $output -Directory)
    if ($package.Count -ne 1) { throw 'Expected one output package.' }
    $cfgs = @(Get-ChildItem -LiteralPath $package[0].FullName -Recurse -Filter aircraft.cfg)
    if ($cfgs.Count -ne 2) { throw 'Expected two imported variations.' }
    $all = @()
    foreach ($cfg in $cfgs) {
        $text = [IO.File]::ReadAllText($cfg.FullName)
        if ($text -notmatch 'base_container="\.\.\\lovis-dc3"' -or
            $text -notmatch 'title="LoVis DC-3 - Test paint - (Classic|Retrofit)"') {
            throw 'Imported aircraft identity or parent is invalid.'
        }
        if ($text -notmatch 'ui_createdby="LoVis"') { throw 'Importer label leaked into aircraft selection.' }
        if ($text -notmatch 'title="(LoVis DC-3 - Test paint - (?:Classic|Retrofit))"') {
            throw 'Cannot find imported title.'
        }
        $identity = $Matches[1]
        $names = Join-Path $package[0].FullName 'html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries'
        $name = @(Get-ChildItem -LiteralPath $names -Filter '*.json' | ForEach-Object {
            Get-Content -Raw -LiteralPath $_.FullName | ConvertFrom-Json
        } | Where-Object { $_.title -eq $identity })
        if ($name.Count -ne 1) { throw 'Expected one readable name record per identity.' }
        $expectedName = if ($identity -match ' - Classic$') { 'Test paint classic' } else { 'Test paint retrofit' }
        if ($name.title -ne $identity -or $name.displayName -ne $expectedName) {
            throw 'Livery display name does not match the original title and imported identity.'
        }
        if ($text -notmatch 'model="\\\.\.\\\.\.\\lovis-dc3\\model\.Lovis' -or
            $text -notmatch 'panel="\\\.\.\\\.\.\\lovis-dc3\\panel' -or
            $text -notmatch 'sound="\\\.\.\\\.\.\\douglas-dc3\\sound"') {
            throw 'Imported aircraft does not use LoVis shared assets.'
        }
        $all += $text
        $textureCfg = [IO.File]::ReadAllText((Join-Path $cfg.DirectoryName 'texture.Lovis\texture.cfg'))
        if ($textureCfg -notmatch [regex]::Escape('fallback.1=..\..\lovis-dc3\texture') -or
            $textureCfg -notmatch [regex]::Escape('fallback.2=..\..\paint\texture.paint') -or
            $textureCfg -notmatch [regex]::Escape('fallback.3=..\..\other\texture.shared') -or
            $textureCfg -notmatch [regex]::Escape('fallback.4=..\..\douglas-dc3\texture')) {
            throw "Referenced paint and fallback order is invalid: $textureCfg"
        }
        if (Test-Path -LiteralPath (Join-Path $cfg.DirectoryName 'texture.Lovis\paint.KTX2')) {
            throw 'Standard livery textures should be referenced, not copied.'
        }
        foreach ($name in @('thumbnail.png','thumbnail_button.png','thumbnail_side.png')) {
            $thumbnail = Join-Path $cfg.DirectoryName "texture.Lovis\$name"
            if (-not (Test-Path -LiteralPath $thumbnail -PathType Leaf)) { throw "Missing $name" }
        }
        if ((Get-FileHash -LiteralPath (Join-Path $cfg.DirectoryName 'texture.Lovis\thumbnail_button.png')).Hash -ne
            (Get-FileHash -LiteralPath (Join-Path $texture 'thumbnail.png')).Hash) {
            throw 'Missing button thumbnail should use the original main preview.'
        }
    }
    if (($all -join "`n") -notmatch 'model\.LovisCargo"' -or
        ($all -join "`n") -notmatch 'model\.LovisCargoRetrofit"') { throw 'Cockpit models were not selected correctly.' }
    $layout = Get-Content -LiteralPath (Join-Path $package[0].FullName 'layout.json') -Raw | ConvertFrom-Json
    foreach ($entry in $layout.content) {
        $file = Get-Item -LiteralPath (Join-Path $package[0].FullName $entry.path.Replace('/','\'))
        if ($file.Length -ne $entry.size) { throw "Invalid layout size: $($entry.path)" }
    }
    $manifest = Get-Content -LiteralPath (Join-Path $package[0].FullName 'manifest.json') -Raw | ConvertFrom-Json
    $size = (Get-ChildItem -LiteralPath $package[0].FullName -Recurse -File | Measure-Object Length -Sum).Sum
    if ([long]$manifest.total_package_size -ne $size) { throw 'Invalid package size.' }
    $rejected = $false
    try { & $importer -LiveryPath $source -DestinationRoot $output -Airframe DC3 | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'An existing import was overwritten.' }

    & $importer -LiveryPath $source -DestinationRoot $output -Airframe C47 | Out-Null
    $c47 = @(Get-ChildItem -LiteralPath $output -Directory | Where-Object { $_.FullName -ne $package[0].FullName })
    if ($c47.Count -ne 1) { throw 'Expected a separate C-47 import.' }
    foreach ($cfg in Get-ChildItem -LiteralPath $c47[0].FullName -Recurse -Filter aircraft.cfg) {
        $text = [IO.File]::ReadAllText($cfg.FullName)
        if ($text -notmatch 'base_container="\.\.\\lovis-c47"' -or
            $text -notmatch 'title="LoVis C-47 - Test paint - (Classic|Retrofit)"') {
            throw 'C-47 import has the wrong parent or identity.'
        }
        if ($text -notmatch 'model="\\\.\.\\\.\.\\lovis-dc3\\model\.LovisPaxCargo(Retrofit)?"' -or
            $text -notmatch 'ui_variation="Test paint - VIP - (Classic|Retrofit)"') {
            throw 'The default C-47 import did not select the VIP passenger cabin.'
        }
        if ($text -notmatch 'ui_createdby="LoVis"') { throw 'Importer label leaked into C-47 selection.' }
        if ($text -notmatch 'model="\\\.\.\\\.\.\\lovis-dc3\\model\.Lovis' -or
            $text -notmatch 'panel="\\\.\.\\\.\.\\lovis-dc3\\panel' -or
            $text -notmatch 'sound="\\\.\.\\\.\.\\douglas-dc3\\sound"') {
            throw 'C-47 import does not use LoVis shared assets.'
        }
    }
    $vipSource = Join-Path $testRoot 'vip-source'
    Copy-Item -LiteralPath $source -Destination $vipSource -Recurse
    $vipCfg = Join-Path $vipSource 'SimObjects\Airplanes\paint\aircraft.cfg'
    [IO.File]::WriteAllText($vipCfg, [IO.File]::ReadAllText($vipCfg).Replace('Test paint', 'VIP paint'))
    & $importer -LiveryPath $vipSource -DestinationRoot $output -Airframe C47 -Configuration VIP | Out-Null
    $vipImports = @(Get-ChildItem -LiteralPath $c47[0].FullName -Recurse -Filter aircraft.cfg |
        Where-Object { [IO.File]::ReadAllText($_.FullName) -match 'title="LoVis C-47 - VIP paint - (Classic|Retrofit)"' })
    if ($vipImports.Count -ne 2) { throw 'Expected Classic and Retrofit C-47 VIP imports.' }
    foreach ($cfg in $vipImports) {
        $text = [IO.File]::ReadAllText($cfg.FullName)
        if ($text -notmatch 'model="\\\.\.\\\.\.\\lovis-dc3\\model\.LovisPaxCargo(Retrofit)?"' -or
            $text -notmatch 'ui_variation="VIP paint - VIP - (Classic|Retrofit)"') {
            throw 'Explicit C-47 VIP import did not select the passenger cabin.'
        }
    }
    foreach ($configuration in @('Cargo','Troop')) {
        & $importer -LiveryPath $source -DestinationRoot $output -Airframe C47 -Configuration $configuration | Out-Null
        $variants = @(Get-ChildItem -LiteralPath $c47[0].FullName -Recurse -Filter aircraft.cfg |
            Where-Object { [IO.File]::ReadAllText($_.FullName) -match ('title="LoVis C-47 - Test paint - ' + $configuration + ' Configuration - (Classic|Retrofit)"') })
        if ($variants.Count -ne 2) { throw "Expected Classic and Retrofit $configuration variants." }
        foreach ($cfg in $variants) {
            $text = [IO.File]::ReadAllText($cfg.FullName)
            if ($text -notmatch ('base_container="\.\.\\lovis-c47-' + $configuration.ToLowerInvariant() + '"') -or
                $text -notmatch 'model="\\\.\.\\\.\.\\lovis-dc3\\model\.LovisCargo') {
                throw "$configuration livery does not use its dedicated loading model and cargo visual."
            }
        }
    }
    if (@(Get-ChildItem -LiteralPath $c47[0].FullName -Recurse -Filter aircraft.cfg).Count -ne 8) {
        throw 'Adding loading configurations did not preserve the original C-47 imports.'
    }
    $rejected = $false
    try { & $importer -LiveryPath $source -DestinationRoot $output -Airframe DC3 -Configuration Troop | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'Military troop geometry must not be used by a DC-3 import.' }
    $rejected = $false
    try { & $importer -LiveryPath $source -DestinationRoot $output -Airframe DC3 -Configuration VIP | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'VIP configuration must be limited to the C-47 importer.' }

    $badSource = Join-Path $testRoot 'bad'
    Copy-Item -LiteralPath $source -Destination $badSource -Recurse
    '[fltsim]', 'fallback.1=..\..\missing-paint\texture.shared' |
        Set-Content -LiteralPath (Join-Path $badSource 'SimObjects\Airplanes\paint\texture.paint\texture.cfg') -Encoding UTF8
    $rejected = $false
    try { & $importer -LiveryPath $badSource -DestinationRoot $output -Airframe C47 | Out-Null } catch { $rejected = $true }
    if (-not $rejected -or @(Get-ChildItem -LiteralPath $output -Force -Directory).Count -ne 2) {
        throw 'Invalid texture dependency was not rejected cleanly.'
    }
    $rootSource = Join-Path $testRoot 'root-paint'
    Copy-Item -LiteralPath $airplane -Destination $rootSource -Recurse
    '[fltsim]', 'fallback.1=..\..\douglas-dc3\texture' |
        Set-Content -LiteralPath (Join-Path $rootSource 'texture.paint\texture.cfg') -Encoding UTF8
    $rejected = $false
    try { & $importer -LiveryPath $rootSource -DestinationRoot $output -Airframe DC3 | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'Duplicate readable title in another package was accepted.' }
    $rootCfg = Join-Path $rootSource 'aircraft.cfg'
    $rootText = [IO.File]::ReadAllText($rootCfg).Replace('Test paint', 'Root paint')
    [IO.File]::WriteAllText($rootCfg, $rootText)
    & $importer -LiveryPath $rootSource -DestinationRoot $output -Airframe DC3 | Out-Null
    if (@(Get-ChildItem -LiteralPath $output -Force -Directory).Count -ne 2) {
        throw 'Imports should remain in two consolidated packages.'
    }
    $dc3Cfgs = @(Get-ChildItem -LiteralPath $package[0].FullName -Recurse -Filter aircraft.cfg)
    if ($dc3Cfgs.Count -ne 4) { throw 'Existing and root-layout variations were not retained.' }
    $jpegSource = Join-Path $testRoot 'jpeg-paint'
    Copy-Item -LiteralPath $source -Destination $jpegSource -Recurse
    $jpegCfg = Join-Path $jpegSource 'SimObjects\Airplanes\paint\aircraft.cfg'
    [IO.File]::WriteAllText($jpegCfg, [IO.File]::ReadAllText($jpegCfg).Replace('Test paint', 'JPEG paint'))
    $jpegTexture = Join-Path $jpegSource 'SimObjects\Airplanes\paint\texture.paint'
    Remove-Item -LiteralPath (Join-Path $jpegTexture 'thumbnail.png')
    Remove-Item -LiteralPath (Join-Path $jpegTexture 'thumbnail_side.png')
    Add-Type -AssemblyName System.Drawing
    $image = New-Object Drawing.Bitmap 4,3
    try { $image.Save((Join-Path $jpegTexture 'thumbnail.jpg'), [Drawing.Imaging.ImageFormat]::Jpeg) }
    finally { $image.Dispose() }
    & $importer -LiveryPath $jpegSource -DestinationRoot $output -Airframe C47 | Out-Null
    $jpegPackage = Get-Item -LiteralPath $c47[0].FullName
    $jpegCfg = @(Get-ChildItem -LiteralPath $jpegPackage.FullName -Recurse -File -Filter aircraft.cfg |
        Where-Object { [IO.File]::ReadAllText($_.FullName) -match 'title="LoVis C-47 - JPEG paint - Classic"' })
    if ($jpegCfg.Count -ne 1) { throw 'The JPEG paint was not added to the C-47 package.' }
    $jpegOutput = Get-Item -LiteralPath (Join-Path $jpegCfg[0].DirectoryName 'texture.Lovis\thumbnail.png')
    $image = [Drawing.Image]::FromFile($jpegOutput.FullName)
    try {
        if ($image.RawFormat.Guid -ne [Drawing.Imaging.ImageFormat]::Png.Guid) { throw 'JPEG preview was not converted to PNG.' }
    } finally { $image.Dispose() }
    if (-not (Test-Path -LiteralPath (Join-Path $jpegOutput.DirectoryName 'thumbnail_side.png'))) {
        throw 'Missing side thumbnail should use the original main preview.'
    }
    $unknownSource = Join-Path $testRoot 'unknown-body'
    Copy-Item -LiteralPath $source -Destination $unknownSource -Recurse
    $unknownCfg = Join-Path $unknownSource 'SimObjects\Airplanes\paint\aircraft.cfg'
    $unknownText = [IO.File]::ReadAllText($unknownCfg).Replace('Test paint', 'Unknown body').Replace('cargostd', 'unrecognized')
    [IO.File]::WriteAllText($unknownCfg, $unknownText)
    & $importer -LiveryPath $unknownSource -DestinationRoot $output -Airframe C47 -Configuration Cargo | Out-Null
    $unknownImports = @(Get-ChildItem -LiteralPath $c47[0].FullName -Recurse -Filter aircraft.cfg |
        Where-Object { [IO.File]::ReadAllText($_.FullName) -match 'title="LoVis C-47 - Unknown body - Cargo Configuration - (Classic|Retrofit)"' })
    if ($unknownImports.Count -ne 2) { throw 'Cargo imports should not require identifying the original cabin model.' }
    foreach ($configuration in @('Cargo','21-Seat','28-Seat','Sleeper')) {
        & $importer -LiveryPath $source -DestinationRoot $output -Airframe DC3 -Configuration $configuration | Out-Null
        $imports = @(Get-ChildItem -LiteralPath $package[0].FullName -Recurse -Filter aircraft.cfg |
            Where-Object { [IO.File]::ReadAllText($_.FullName) -match ('title="LoVis DC-3 - Test paint - ' + [regex]::Escape($configuration) + ' Configuration - (Classic|Retrofit)"') })
        if ($imports.Count -ne 2) { throw "Expected two DC-3 $configuration configurations." }
        foreach ($cfg in $imports) {
            $text = [IO.File]::ReadAllText($cfg.FullName)
            $model = if ($configuration -eq 'Cargo') { 'LovisCargo' } else { 'LovisPax' }
            if ($text -notmatch [regex]::Escape('base_container="..\lovis-dc3-' + $configuration.ToLowerInvariant() + '"') -or
                $text -notmatch [regex]::Escape('\..\..\lovis-dc3\model.' + $model)) {
                throw "Incorrect DC-3 $configuration parent or model."
            }
        }
    }
    $conflictingSource = Join-Path $testRoot 'conflicting-cockpit'
    Copy-Item -LiteralPath $source -Destination $conflictingSource -Recurse
    $conflictingCfg = Join-Path $conflictingSource 'SimObjects\Airplanes\paint\aircraft.cfg'
    $conflictingText = [IO.File]::ReadAllText($conflictingCfg).Replace('title="Test paint classic"', 'title="Test paint classic retrofit"')
    [IO.File]::WriteAllText($conflictingCfg, $conflictingText)
    $rejected = $false
    try { & $importer -LiveryPath $conflictingSource -DestinationRoot $output -Airframe C47 -Configuration Cargo | Out-Null } catch {
        $rejected = $_.Exception.Message -match 'Conflicting cockpit names'
    }
    if (-not $rejected) { throw 'Conflicting explicit cockpit names must not be guessed.' }
    $rejected = $false
    try { & $importer -LiveryPath $source -Airframe C47 | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'A noninteractive import requires the active Community destination.' }
    Write-Output 'Livery import tests passed.'
} finally {
    if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
