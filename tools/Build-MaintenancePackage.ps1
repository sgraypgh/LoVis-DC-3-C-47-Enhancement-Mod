param(
    [string]$SdkRoot=$env:MSFS_SDK,
    [string]$DuckworksAircraftRoot,
    [string]$StockCockpitConfigPath,
    [switch]$SkipWasm
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Split-Path $PSScriptRoot -Parent
$source=Join-Path $root 'src\maintenance'
$generated=Join-Path $root '.build\maintenance'
$module=Join-Path $root 'modules\LovisAutomaticOwner20261122-9dae01ad.wasm'
$dc3=Join-Path $root 'SimObjects\Airplanes\lovis-dc3'
$c47=Join-Path $root 'SimObjects\Airplanes\lovis-c47'
$cargo=Join-Path $root 'SimObjects\Airplanes\lovis-c47-cargo'
$troop=Join-Path $root 'SimObjects\Airplanes\lovis-c47-troop'
if($StockCockpitConfigPath) {
    if(-not (Test-Path -LiteralPath $StockCockpitConfigPath -PathType Leaf)){
        throw 'StockCockpitConfigPath must name a readable copy of the original DC-3 cockpit.cfg.'
    }
    $cockpit=[IO.File]::ReadAllText((Resolve-Path -LiteralPath $StockCockpitConfigPath).ProviderPath)
    $section=[regex]::Match($cockpit,'(?ims)^\[ALTIMETERS\][^\r\n]*\r?\n(.*?)(?=^\[|\z)')
    if(-not $section.Success -or $section.Groups[1].Value -notmatch '(?im)^\s*altimeter\.0\s*=\s*1\s*$' -or
       $section.Groups[1].Value -notmatch '(?im)^\s*altimeter\.1\s*=\s*1\s*$'){
        throw 'The supplied cockpit.cfg must configure both independent altimeters.'
    }
    foreach($target in @($dc3,$c47)){
        Copy-Item -LiteralPath $StockCockpitConfigPath -Destination (Join-Path $target 'cockpit.cfg') -Force
    }
}
foreach($target in @($dc3,$c47)){
    if(-not (Test-Path -LiteralPath (Join-Path $target 'cockpit.cfg') -PathType Leaf)){
        throw 'Supply -StockCockpitConfigPath with a readable copy of the original DC-3 cockpit.cfg.'
    }
}
if($DuckworksAircraftRoot) {
    $baseConfig=Join-Path $DuckworksAircraftRoot 'aircraft.cfg'
    if(-not (Test-Path -LiteralPath $baseConfig -PathType Leaf)){
        throw 'DuckworksAircraftRoot must name the Duckworks douglas-dc3 aircraft folder.'
    }
    $base=[IO.File]::ReadAllText($baseConfig)
    if($base -match '(?im)^\[VARIATION\]' -or $base -notmatch '(?im)^\[GENERAL\]'){
        throw 'The supplied Duckworks aircraft.cfg is not a base aircraft configuration.'
    }
    $base=[regex]::Replace($base,'(?ims)^\[FLTSIM\.\d+\][^\r\n]*(?:\r?\n)(.*?)(?=^\[|\z)','')
    if($base -match '(?im)^\[FLTSIM\.'){throw 'Failed to remove base aircraft variations.'}
    foreach($pair in @(@($dc3,'LovisDC3-variations.cfg'),@($c47,'LovisC47-variations.cfg'))){
        $target=$pair[0]
        $variations=[IO.File]::ReadAllText((Join-Path $source $pair[1]))
        $targetBase=$base
        if($target -eq $c47){
            $modelPattern='(?im)^icao_model\s*=.*$'
            if([regex]::Matches($targetBase,$modelPattern).Count -ne 1){throw 'Expected one ICAO model in the Duckworks base configuration.'}
            $targetBase=[regex]::Replace($targetBase,$modelPattern,'icao_model = "Douglas C-47"')
        }
        New-Item -ItemType Directory -Path $target -Force | Out-Null
        [IO.File]::WriteAllText((Join-Path $target 'aircraft.cfg'),
            ($targetBase.TrimEnd()+"`r`n`r`n"+$variations),(New-Object Text.UTF8Encoding($false)))
        foreach($name in @('cameras.cfg','gameplay.cfg','Approach.flt','apron.flt','Cruise.flt','Final.flt','runway.FLT')){
            $inputPath=Join-Path $DuckworksAircraftRoot $name
            if(-not (Test-Path -LiteralPath $inputPath -PathType Leaf)){throw "Missing Duckworks aircraft asset: $inputPath"}
            Copy-Item -LiteralPath $inputPath -Destination (Join-Path $target $name) -Force
        }
    }
    foreach($pair in @(
        @('model.PaxLeftDoor','dc3PAXL'),@('model.Cargo','dc3_Cargo'),
        @('model.PaxCargo','dc3_PaxCargo'),@('model.PaxRightDoor','dc3PAXR'),
        @('model.PaxLeftDoorMOD','dc3PAXL'),@('model.cargoMOD','dc3_Cargo'),
        @('model.PaxCargoMOD','dc3_PaxCargo')
    )){
        $dir=$pair[0]; $name=$pair[1]
        $target=Join-Path $dc3 $dir
        New-Item -ItemType Directory -Path $target -Force | Out-Null
        $files=@("${name}_interior_LOD00.bin")
        if($dir -match 'MOD$'){$files+=@("${name}_interior.xml","${name}_interior_LOD00.gltf")}
        foreach($file in $files){
            $inputPath=Join-Path (Join-Path $DuckworksAircraftRoot $dir) $file
            if(-not (Test-Path -LiteralPath $inputPath -PathType Leaf)){throw "Missing Duckworks cockpit asset: $inputPath"}
            Copy-Item -LiteralPath $inputPath -Destination (Join-Path $target $file) -Force
        }
    }
}
if(-not (Test-Path -LiteralPath (Join-Path $c47 'aircraft.cfg') -PathType Leaf)){
    throw 'Build the standalone C-47 with -DuckworksAircraftRoot pointing to the Duckworks douglas-dc3 folder.'
}
foreach($target in @($dc3,$c47)){
    $apronPath=Join-Path $target 'apron.flt'
    $apron=[IO.File]::ReadAllText($apronPath)
    $pattern='(?im)^(PropellerLeverPct\s*=\s*)[^\r\n]*'
    if([regex]::Matches($apron,$pattern).Count -ne 2){throw "Expected two propeller lever entries in $apronPath"}
    $updated=[regex]::Replace($apron,$pattern,'${1}0')
    if($updated -cne $apron){[IO.File]::WriteAllText($apronPath,$updated,(New-Object Text.UTF8Encoding($false)))}
}
foreach($name in @('engines.cfg','systems.cfg')){
    Copy-Item -LiteralPath (Join-Path $root "SimObjects\Airplanes\lovis-dc3\$name") `
        -Destination (Join-Path $c47 $name) -Force
}
$cargoBase=[IO.File]::ReadAllText((Join-Path $c47 'aircraft.cfg'))
$cargoBase=[regex]::Replace($cargoBase,'(?ims)^\[FLTSIM\.\d+\][^\r\n]*(?:\r?\n)(.*?)(?=^\[|\z)','')
if($cargoBase -match '(?im)^\[FLTSIM\.'){throw 'Failed to remove C-47 variations for cargo configuration.'}
foreach($pair in @(@($cargo,'LovisC47Cargo-variations.cfg'),@($troop,'LovisC47Troop-variations.cfg'))){
    $target=$pair[0]
    New-Item -ItemType Directory -Path $target -Force | Out-Null
    foreach($name in @('engines.cfg','systems.cfg','cockpit.cfg','cameras.cfg','gameplay.cfg',
        'Approach.flt','apron.flt','Cruise.flt','Final.flt','runway.FLT')){
        Copy-Item -LiteralPath (Join-Path $c47 $name) -Destination (Join-Path $target $name) -Force
    }
    $texture=Join-Path $target 'texture.Lovis'
    New-Item -ItemType Directory -Path $texture -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $c47 'texture.Lovis\texture.cfg') -Destination (Join-Path $texture 'texture.cfg') -Force
    $variations=[IO.File]::ReadAllText((Join-Path $source $pair[1]))
    [IO.File]::WriteAllText((Join-Path $target 'aircraft.cfg'),($cargoBase.TrimEnd()+"`r`n`r`n"+$variations),
        (New-Object Text.UTF8Encoding($false)))
}
$dc3Variants=@(
    @{Slug='cargo'; Label='Cargo'; Model='Cargo'},
    @{Slug='21-seat'; Label='21-Seat'; Model='Pax'},
    @{Slug='28-seat'; Label='28-Seat'; Model='Pax'},
    @{Slug='sleeper'; Label='Sleeper'; Model='Pax'}
)
$dc3Base=[IO.File]::ReadAllText((Join-Path $dc3 'aircraft.cfg'))
$dc3Base=[regex]::Replace($dc3Base,'(?ims)^\[FLTSIM\.\d+\][^\r\n]*(?:\r?\n)(.*?)(?=^\[|\z)','')
if($dc3Base -match '(?im)^\[FLTSIM\.'){throw 'Failed to remove DC-3 variations.'}
$dc3Variation=[IO.File]::ReadAllText((Join-Path $source 'LovisDC3-variations.cfg'))
$dc3Targets=@()
foreach($variant in $dc3Variants){
    $target=Join-Path $root ('SimObjects\Airplanes\lovis-dc3-'+$variant.Slug)
    $dc3Targets+= $target
    New-Item -ItemType Directory -Path (Join-Path $target 'texture.Lovis') -Force | Out-Null
    foreach($name in @('engines.cfg','systems.cfg','cockpit.cfg','cameras.cfg','gameplay.cfg',
        'Approach.flt','apron.flt','Cruise.flt','Final.flt','runway.FLT')){
        Copy-Item -LiteralPath (Join-Path $dc3 $name) -Destination (Join-Path $target $name) -Force
    }
    $textureConfig=[IO.File]::ReadAllText((Join-Path $dc3 'texture.Lovis\texture.cfg'))
    if(-not $textureConfig.Contains('fallback.2=..\texture')){throw 'Missing expected DC-3 texture fallback.'}
    $textureConfig=$textureConfig.Replace('fallback.2=..\texture','fallback.2=..\..\lovis-dc3\texture')
    [IO.File]::WriteAllText((Join-Path $target 'texture.Lovis\texture.cfg'),$textureConfig,(New-Object Text.UTF8Encoding($false)))
    $variations=$dc3Variation.Replace('LoVis DC-3 Classic',('LoVis DC-3 - '+$variant.Label+' Configuration - Classic')).
        Replace('LoVis DC-3 Retrofit',('LoVis DC-3 - '+$variant.Label+' Configuration - Retrofit')).
        Replace('VIP - Classic',($variant.Label+' Configuration - Classic')).
        Replace('VIP - Retrofit',($variant.Label+' Configuration - Retrofit')).
        Replace('model.LovisPax',('model.Lovis'+$variant.Model))
    [IO.File]::WriteAllText((Join-Path $target 'aircraft.cfg'),($dc3Base.TrimEnd()+"`r`n`r`n"+$variations),
        (New-Object Text.UTF8Encoding($false)))
}
if(-not $SkipWasm) {
    if(-not $SdkRoot){throw 'Supply -SdkRoot with the installed MSFS SDK directory, or set MSFS_SDK.'}
    $compiler=Join-Path $SdkRoot 'WASM\llvm\bin\clang-cl.exe'
    $linker=Join-Path $SdkRoot 'WASM\llvm\bin\wasm-ld.exe'
    if(-not (Test-Path -LiteralPath $compiler) -or -not (Test-Path -LiteralPath $linker)){
        throw 'MSFS SDK WASM compiler/linker not found.'
    }
    New-Item -ItemType Directory -Path $generated -Force | Out-Null
    New-Item -ItemType Directory -Path (Split-Path $module -Parent) -Force | Out-Null
    $objects=@()
    foreach($name in @('LovisControlArchiveOwner-store','LovisAutomaticOwner20261122','LovisProbeStackGuard')) {
        $object=Join-Path $generated "LovisAutomaticOwner20261122-$name.obj"
        & $compiler '--target=wasm32-unknown-wasi' "/clang:--sysroot=$SdkRoot\WASM\wasi-sysroot" `
            '/clang:-std=c++17' '/clang:-mbulk-memory' '/clang:-fvisibility=hidden' `
            '/clang:-fno-stack-protector' '/clang:-fno-exceptions' '/clang:-fms-extensions' `
            '/D_MSFS_WASM' '/DNOMINMAX' '/D_LIBCPP_NO_EXCEPTIONS' '/D_LIBCPP_HAS_NO_THREADS' `
            "/I$SdkRoot\WASM\include" "/I$SdkRoot\WASM\wasi-sysroot\include" `
            "/I$SdkRoot\SimConnect SDK\include" `
            "/I$SdkRoot\WASM\wasi-sysroot\include\c++\v1" '/c' (Join-Path $source "$name.cpp") "/Fo$object"
        if($LASTEXITCODE -ne 0){throw "Compilation failed: $name"}
        $objects+=$object
    }
    $lib=Join-Path $SdkRoot 'WASM\wasi-sysroot\lib\wasm32-wasi'
    # Archive parsing beneath the request dispatcher exceeds the default 64 KB stack.
    & $linker '--no-entry' '--stack-guard-page' '-z' 'stack-size=131072' `
        '--allow-undefined' '--export-dynamic' '--export-table' '--export=__data_end' `
        '--export=malloc' '--export=free' '--export=__wasm_call_ctors' '--export=mallinfo' `
        '--export=mchunkit_begin' '--export=mchunkit_next' '--export=get_pages_state' `
        '--export=mark_decommit_pages' '-L' $lib $objects '-lc++' '-lc++abi' '-lc' `
        (Join-Path $lib 'libclang_rt.builtins-wasm32.a') '-lc' `
        (Join-Path $SdkRoot 'WASM\WasmVersions\MSFS_WasmVersions.a') '--export=GetSimConnectVersion' `
        '--export=GetExtensionVersion' '--export=GetExtensionVersionBuffer' '-o' $module
    if($LASTEXITCODE -ne 0){throw 'WASM linking failed.'}
}
if(-not (Test-Path -LiteralPath $module)){throw 'Build the native WASM before using -SkipWasm.'}
New-Item -ItemType Directory -Path $generated -Force | Out-Null
& (Join-Path $PSScriptRoot 'Build-BlowerPlacardArtwork.ps1') `
    -OutputPath (Join-Path $generated 'LovisBlowerPlacard.rgba')
& (Join-Path $PSScriptRoot 'Build-BlowerPlacardArtwork.ps1') `
    -OutputPath (Join-Path $generated 'LovisOxygenPlacard.rgba') -Oxygen
& (Join-Path $PSScriptRoot 'Build-BlowerPlacardArtwork.ps1') `
    -OutputPath (Join-Path $generated 'LovisFireWarning.rgba') -FireWarning
& (Join-Path $PSScriptRoot 'Build-BlowerPlacardArtwork.ps1') `
    -OutputPath (Join-Path $generated 'LovisAutopilotInop.rgba') -Inop 'AUTOMATIC'
& (Join-Path $PSScriptRoot 'Build-BlowerPlacardArtwork.ps1') `
    -OutputPath (Join-Path $generated 'LovisPumpSelectorInop.rgba') -Inop 'PUMP SELECTOR'
& (Join-Path $PSScriptRoot 'Build-BlowerPlacardArtwork.ps1') `
    -OutputPath (Join-Path $generated 'LovisRemoveBeforeFlight.rgba') -Streamer
$previousDuckworks=$env:LOVIS_DUCKWORKS_AIRCRAFT
if($DuckworksAircraftRoot){$env:LOVIS_DUCKWORKS_AIRCRAFT=$DuckworksAircraftRoot}
try {
    $node=Get-Command node.exe -ErrorAction SilentlyContinue
    if($node) {
        & $node.Source (Join-Path $PSScriptRoot 'Build-MaintenancePackage.cjs')
        if($LASTEXITCODE -ne 0){throw 'Maintenance JavaScript generation failed.'}
    } else {
        $code=Get-Command code.cmd -ErrorAction SilentlyContinue
        if(-not $code){throw 'Node.js or the existing VS Code runtime is required.'}
        $executable=Join-Path (Split-Path (Split-Path $code.Source -Parent) -Parent) 'Code.exe'
        $previous=$env:ELECTRON_RUN_AS_NODE
        try {
            $env:ELECTRON_RUN_AS_NODE='1'
            $process=Start-Process -FilePath $executable `
                -ArgumentList ('"'+(Join-Path $PSScriptRoot 'Build-MaintenancePackage.cjs')+'"') `
                -Wait -PassThru -RedirectStandardOutput (Join-Path $generated 'generate.out') `
                -RedirectStandardError (Join-Path $generated 'generate.err')
            if($process.ExitCode -ne 0){
                Get-Content -LiteralPath (Join-Path $generated 'generate.err')
                throw 'Maintenance JavaScript generation failed.'
            }
            Get-Content -LiteralPath (Join-Path $generated 'generate.out')
        } finally {$env:ELECTRON_RUN_AS_NODE=$previous}
    }
} finally {$env:LOVIS_DUCKWORKS_AIRCRAFT=$previousDuckworks}
foreach($pair in @(
    @('model.PaxLeftDoor','dc3PAXL'),@('model.Cargo','dc3_Cargo'),
    @('model.PaxCargo','dc3_PaxCargo'),@('model.PaxRightDoor','dc3PAXR'),
    @('model.PaxLeftDoorMOD','dc3PAXL'),@('model.cargoMOD','dc3_Cargo'),
    @('model.PaxCargoMOD','dc3_PaxCargo')
)){
    $dir=$pair[0]; $name=$pair[1]
    $xmlPath=Join-Path (Join-Path $dc3 $dir) "${name}_interior.xml"
    if(-not (Test-Path -LiteralPath $xmlPath -PathType Leaf)){
        throw "Missing cockpit XML: $xmlPath. Rebuild with -DuckworksAircraftRoot."
    }
    $xml=[IO.File]::ReadAllText($xmlPath)
    foreach($lod in 1..3){
        $file="${name}_interior_LOD0${lod}.gltf"
        $xml=$xml.Replace("ModelFile=`"$file`"","ModelFile=`"..\..\douglas-dc3\$dir\$file`"")
    }
    [IO.File]::WriteAllText($xmlPath,$xml,(New-Object Text.UTF8Encoding($false)))
}
$layoutPath=Join-Path $root 'layout.json'
$layout=Get-Content -LiteralPath $layoutPath -Raw | ConvertFrom-Json
$retired=@(
    'SimObjects/Airplanes/douglas-dc3-livery-PLmetal/model.PAXL/model.CFG',
    'SimObjects/Airplanes/JK_C-47_NATS/flight_model.cfg',
    'SimObjects/Airplanes/lovis-dc3/sound/sound.xml',
    'LoVis DC-3 Electrical System Test Protocol.txt',
    'LoVis DC-3 Master Flight Test Protocol.txt',
    'LoVis DC-3 - Internal Testing and Verification.txt',
    'LoVis DC-3 Classic - Outstanding Work Summary.txt',
    'Import-LovisLivery.ps1',
    'Import-LovisLivery.cmd',
    'Consolidate-LovisLiveries.ps1',
    'Install-LovisLiveries.ps1'
)
$layout.content=@($layout.content | Where-Object { $_.path -notin $retired })
foreach($entry in $layout.content){
    if($entry.path.StartsWith('SimObjects/Airplanes/douglas-dc3/',[StringComparison]::OrdinalIgnoreCase) -and
       -not $entry.path.StartsWith('SimObjects/Airplanes/douglas-dc3/sound/',[StringComparison]::OrdinalIgnoreCase) -and
       $entry.path -ine 'SimObjects/Airplanes/douglas-dc3/model.PaxCargo/dc3_PaxCargo.xml'){
        $entry.path='SimObjects/Airplanes/lovis-dc3/'+$entry.path.Substring('SimObjects/Airplanes/douglas-dc3/'.Length)
    }
}
foreach($relative in @(
    'readme.txt',
    'Documents\LoVis DC-3 and C-47 - Quick Start and Livery Guide.pdf',
    'Documents\LoVis DC-3 and C-47 - Combined Pilot Handbook.pdf',
    'Livery Importer\README.txt',
    'Livery Importer\Import-LovisLivery.ps1',
    'Livery Importer\Import-LovisLivery.cmd',
    'Livery Importer\Delete-LovisLivery.ps1',
    'Livery Importer\Delete-LovisLivery.cmd',
    'Livery Importer\Livery-Common.ps1',
    'Livery Importer\Consolidate-LovisLiveries.ps1',
    'Livery Importer\Install-LovisLiveries.ps1',
    'ModelBehaviorDefs\LovisDC3\Engines.xml',
    'ModelBehaviorDefs\LovisDC3\Windows.xml',
    'ModelBehaviorDefs\LovisDC3\Airframe.xml',
    'ModelBehaviorDefs\LovisDC3\CabinHeat.xml',
    'ModelBehaviorDefs\LovisDC3\Oxygen.xml',
    'ModelBehaviorDefs\LovisDC3\Deice.xml',
    'ModelBehaviorDefs\LovisDC3\FireWarning.xml',
    'ModelBehaviorDefs\LovisDC3\GroundEquipment.xml',
    'ModelBehaviorDefs\LovisDC3\Hydraulics.xml',
    'html_ui\Pages\VCockpit\Instruments\LovisDC3\LovisPersistence.js',
    'html_ui\Pages\VCockpit\Instruments\LovisDC3\LovisMaintenance2.js',
    'html_ui\Pages\VCockpit\Instruments\LovisDC3\LovisPersistence.html',
    'html_ui\Pages\VCockpit\Instruments\LovisDC3\LovisSperry.js',
    'html_ui\efb_ui\efb_apps\LovisDC3Logbook\LovisDC3Logbook.js',
    'html_ui\efb_ui\efb_apps\LovisDC3Logbook\LovisDC3Logbook.css',
    'html_ui\efb_ui\efb_apps\LovisDC3Logbook\Assets\dc3-planform.svg',
    'SimObjects\Airplanes\lovis-dc3\model.common\dc3_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.common\dc3_interior_retrofit.xml',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPax\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPaxRetrofit\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisCargo\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisCargoRetrofit\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPaxCargo\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPaxCargoRetrofit\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPaxRight\model.cfg',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPropPax\LovisPropExterior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPropCargo\LovisPropExterior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPropPaxCargo\LovisPropExterior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.LovisPropPaxRight\LovisPropExterior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.PaxCargo\dc3_PaxCargo_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.PaxCargoMOD\dc3_PaxCargo_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.PaxCargo\dc3_PaxCargo_interior_LOD00.gltf',
    'SimObjects\Airplanes\lovis-dc3\model.PaxCargo\DC3_Hyd_SightBall.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxCargo\LovisSperryControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxCargo\LovisOxygenControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxRightDoor\dc3PAXR_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.PaxRightDoor\dc3PAXR_interior_LOD00.gltf',
    'SimObjects\Airplanes\lovis-dc3\model.PaxRightDoor\DC3_Hyd_SightBall.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxRightDoor\LovisSperryControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxRightDoor\LovisOxygenControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxLeftDoor\dc3PAXL_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.PaxLeftDoorMOD\dc3PAXL_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.PaxLeftDoor\dc3PAXL_interior_LOD00.gltf',
    'SimObjects\Airplanes\lovis-dc3\model.PaxLeftDoor\DC3_Hyd_SightBall.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxLeftDoor\LovisSperryControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.PaxLeftDoor\LovisOxygenControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.Cargo\dc3_Cargo_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.cargoMOD\dc3_Cargo_interior.xml',
    'SimObjects\Airplanes\lovis-dc3\model.Cargo\dc3_Cargo_interior_LOD00.gltf',
    'SimObjects\Airplanes\lovis-dc3\model.Cargo\DC3_Hyd_SightBall.bin',
    'SimObjects\Airplanes\lovis-dc3\model.Cargo\LovisSperryControls.bin',
    'SimObjects\Airplanes\lovis-dc3\model.Cargo\LovisOxygenControls.bin',
    'SimObjects\Airplanes\lovis-dc3\texture\LOVIS_SPERRY_ALB.PNG.KTX2',
    'SimObjects\Airplanes\lovis-dc3\texture\LOVIS_SPERRY_ALB.PNG.KTX2.json',
    'SimObjects\Airplanes\lovis-dc3\texture\LOVIS_SPERRY_VALVE_ALB.PNG.KTX2',
    'SimObjects\Airplanes\lovis-dc3\texture\LOVIS_SPERRY_VALVE_ALB.PNG.KTX2.json',
    'SimObjects\Airplanes\lovis-dc3\systems.cfg',
    'SimObjects\Airplanes\lovis-dc3\engines.cfg',
    'SimObjects\Airplanes\lovis-dc3\aircraft.cfg',
    'SimObjects\Airplanes\lovis-dc3\cockpit.cfg',
    'SimObjects\Airplanes\lovis-dc3\texture.Lovis\texture.cfg',
    'SimObjects\Airplanes\lovis-dc3\flight_model.cfg',
    'SimObjects\Airplanes\lovis-c47\aircraft.cfg',
    'SimObjects\Airplanes\lovis-c47\cockpit.cfg',
    'SimObjects\Airplanes\lovis-c47\engines.cfg',
    'SimObjects\Airplanes\lovis-c47\flight_model.cfg',
    'SimObjects\Airplanes\lovis-c47\systems.cfg',
    'SimObjects\Airplanes\lovis-c47\cameras.cfg',
    'SimObjects\Airplanes\lovis-c47\gameplay.cfg',
    'SimObjects\Airplanes\lovis-c47\Approach.flt',
    'SimObjects\Airplanes\lovis-c47\apron.flt',
    'SimObjects\Airplanes\lovis-c47\Cruise.flt',
    'SimObjects\Airplanes\lovis-c47\Final.flt',
    'SimObjects\Airplanes\lovis-c47\runway.FLT',
    'SimObjects\Airplanes\lovis-c47\texture.Lovis\texture.cfg',
    'SimObjects\Airplanes\douglas-dc3\sound\sound.xml',
    'SimObjects\Airplanes\douglas-dc3\model.PaxCargo\dc3_PaxCargo.xml',
    'SimObjects\Airplanes\lovis-dc3\texture\PROP_BLUR.PNG.KTX2',
    'SimObjects\Airplanes\lovis-dc3\texture\PROP_BLUR.PNG.KTX2.json',
    'SimObjects\Airplanes\lovis-dc3\texture\PROBODY.PNG.KTX2',
    'SimObjects\Airplanes\lovis-dc3\texture\PROBODY.PNG.KTX2.json',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisPreheaterEngine_0.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisPreheaterEngine_1.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisPreheaterEngineInside_0.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisPreheaterEngineInside_1.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisEngineBackfire.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisEngineBackfireInside.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisEngineSputter.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisEngineSputterInside.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisEngineKnock.wav',
    'SimObjects\Airplanes\douglas-dc3\sound\LovisEngineKnockInside.wav',
    'MaterialLibs\lovis-preheater\Library.xml',
    'MaterialLibs\lovis-preheater\Textures\LOVISHEATERSMOKE.PNG.KTX2',
    'MaterialLibs\lovis-preheater\Textures\LOVISHEATERSMOKE.PNG.KTX2.json',
    'MaterialLibs\lovis-preheater\Textures\LoVisHeaterSmoke.png.ktx2.FLAGS',
    'VisualEffectLibs\lovis-preheater\effects\LoVisHeaterSmoke.spb',
    'VisualEffectLibs\lovis-preheater\effects\VisualEffectLibrary.xml',
    'Effects\LOVIS_CockpitLight.fx',
    'modules\LovisAutomaticOwner20261122-9dae01ad.wasm'
)) {
    $item=Get-Item -LiteralPath (Join-Path $root $relative)
    $entry=@($layout.content | Where-Object {$_.path.Replace('/','\') -ceq $relative})
    if($entry.Count -gt 1){throw "Duplicate package layout entry: $relative"}
    if($entry.Count -eq 0){
        $new=[pscustomobject]@{path=$relative.Replace('\','/');size=[Int64]$item.Length;date=$item.LastWriteTimeUtc.ToFileTimeUtc()}
        $layout.content=@($layout.content)+@($new)
    } else {
        $entry[0].size=[Int64]$item.Length
        $entry[0].date=$item.LastWriteTimeUtc.ToFileTimeUtc()
    }
}
foreach($item in Get-ChildItem -LiteralPath (@($dc3,$c47,$cargo,$troop)+$dc3Targets) -Recurse -File){
    $relative=$item.FullName.Substring($root.Length+1).Replace('\','/')
    $entry=@($layout.content | Where-Object {$_.path -ceq $relative})
    if($entry.Count -gt 1){throw "Duplicate package layout entry: $relative"}
    if($entry.Count -eq 0){
        $layout.content=@($layout.content)+@([pscustomobject]@{
            path=$relative;size=[Int64]$item.Length;date=$item.LastWriteTimeUtc.ToFileTimeUtc()
        })
    } else {
        $entry[0].size=[Int64]$item.Length
        $entry[0].date=$item.LastWriteTimeUtc.ToFileTimeUtc()
    }
}
[IO.File]::WriteAllText($layoutPath,(($layout|ConvertTo-Json -Depth 12)+"`n"),(New-Object Text.UTF8Encoding($false)))
Write-Output 'Repository package rebuilt. No installed simulator files or saved records were changed.'
