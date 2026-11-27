param(
    [string]$SdkRoot=$env:MSFS_SDK,
    [switch]$SkipWasm
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Split-Path $PSScriptRoot -Parent
$source=Join-Path $root 'src\maintenance'
$generated=Join-Path $root '.build\maintenance'
$module=Join-Path $root 'modules\LovisAutomaticOwner20261122-9dae01ad.wasm'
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
            "/I$SdkRoot\WASM\wasi-sysroot\include\c++\v1" '/c' (Join-Path $source "$name.cpp") "/Fo$object"
        if($LASTEXITCODE -ne 0){throw "Compilation failed: $name"}
        $objects+=$object
    }
    $lib=Join-Path $SdkRoot 'WASM\wasi-sysroot\lib\wasm32-wasi'
    & $linker '--no-entry' '--stack-guard-page' '--allow-undefined' '--export-dynamic' '--export-table' `
        '--export=malloc' '--export=free' '--export=__wasm_call_ctors' '--export=mallinfo' `
        '--export=mchunkit_begin' '--export=mchunkit_next' '--export=get_pages_state' `
        '--export=mark_decommit_pages' '-L' $lib $objects '-lc++' '-lc++abi' '-lc' `
        (Join-Path $lib 'libclang_rt.builtins-wasm32.a') '-lc' `
        (Join-Path $SdkRoot 'WASM\WasmVersions\MSFS_WasmVersions.a') '--export=GetSimConnectVersion' `
        '--export=GetExtensionVersion' '--export=GetExtensionVersionBuffer' '-o' $module
    if($LASTEXITCODE -ne 0){throw 'WASM linking failed.'}
}
if(-not (Test-Path -LiteralPath $module)){throw 'Build the native WASM before using -SkipWasm.'}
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
$layoutPath=Join-Path $root 'layout.json'
$layout=Get-Content -LiteralPath $layoutPath -Raw | ConvertFrom-Json
foreach($relative in @(
    'LoVis DC-3 Electrical System Test Protocol.txt',
    'LoVis DC-3 Master Flight Test Protocol.txt',
    'readme.txt',
    'ModelBehaviorDefs\LovisDC3\Engines.xml',
    'ModelBehaviorDefs\LovisDC3\Hydraulics.xml',
    'html_ui\Pages\VCockpit\Instruments\LovisDC3\LovisPersistence.js',
    'html_ui\efb_ui\efb_apps\LovisDC3Logbook\LovisDC3Logbook.js',
    'html_ui\efb_ui\efb_apps\LovisDC3Logbook\LovisDC3Logbook.css',
    'SimObjects\Airplanes\douglas-dc3\model.common\dc3_interior.xml',
    'SimObjects\Airplanes\douglas-dc3\model.common\dc3_interior_retrofit.xml',
    'SimObjects\Airplanes\douglas-dc3\model.PaxLeftDoor\dc3PAXL_interior.xml',
    'SimObjects\Airplanes\douglas-dc3\model.PaxLeftDoor\dc3PAXL_interior_LOD00.gltf',
    'SimObjects\Airplanes\douglas-dc3\model.PaxLeftDoor\DC3_Hyd_SightBall.bin',
    'SimObjects\Airplanes\douglas-dc3\systems.cfg',
    'SimObjects\Airplanes\douglas-dc3\sound\sound.xml',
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
[IO.File]::WriteAllText($layoutPath,(($layout|ConvertTo-Json -Depth 12)+"`n"),(New-Object Text.UTF8Encoding($false)))
Write-Output 'Repository package rebuilt. No installed simulator files or saved records were changed.'
