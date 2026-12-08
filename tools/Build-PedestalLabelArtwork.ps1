param([Parameter(Mandatory=$true)][string]$SourceKtx2,[string]$FontFamily='Bahnschrift')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
# Patch origin and lettering metrics measured from the original FUEL / CROSSFEED words (PEDESTALC_ALB texels).
$patchX=1700;$patchY=896;$width=1024;$height=128
$capTop=941;$capHeight=34;$gap=8;$leftWordRight=2121;$rightWordLeft=2204
$scale=4
$bitmap=New-Object Drawing.Bitmap -ArgumentList ($width*$scale),($height*$scale)
$graphics=[Drawing.Graphics]::FromImage($bitmap)
$family=New-Object Drawing.FontFamily $FontFamily
$brush=New-Object Drawing.SolidBrush ([Drawing.Color]::White)
$format=[Drawing.StringFormat]::GenericTypographic
function Get-Glyph([string]$character) {
    $path=New-Object Drawing.Drawing2D.GraphicsPath ([Drawing.Drawing2D.FillMode]::Winding)
    $path.AddString($character,$family,[int][Drawing.FontStyle]::Regular,100,(New-Object Drawing.PointF 0,0),$format)
    $path
}
try {
    $graphics.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear([Drawing.Color]::Black)
    $reference=Get-Glyph 'H';$capBounds=$reference.GetBounds();$reference.Dispose()
    $size=$capHeight*$scale/$capBounds.Height
    foreach($word in @(@('DEICING',$leftWordRight,$true),@('BOOT',$rightWordLeft,$false))) {
        $glyphs=@($word[0].ToCharArray() | ForEach-Object {Get-Glyph ([string]$_)})
        $total=($glyphs | ForEach-Object {$_.GetBounds().Width*$size} | Measure-Object -Sum).Sum+($glyphs.Count-1)*$gap*$scale
        $cursor=if($word[2]){($word[1]+1-$patchX)*$scale-$total}else{($word[1]-$patchX)*$scale}
        foreach($glyph in $glyphs) {
            $bounds=$glyph.GetBounds()
            $matrix=New-Object Drawing.Drawing2D.Matrix
            $matrix.Translate([single]$cursor,[single](($capTop-$patchY)*$scale))
            $matrix.Scale([single]$size,[single]$size)
            $matrix.Translate([single](-$bounds.X),[single](-$capBounds.Y))
            $glyph.Transform($matrix);$matrix.Dispose()
            $graphics.FillPath($brush,$glyph)
            $cursor+=$bounds.Width*$size+$gap*$scale
            $glyph.Dispose()
        }
    }
    $rect=New-Object Drawing.Rectangle -ArgumentList 0,0,$bitmap.Width,$bitmap.Height
    $locked=$bitmap.LockBits($rect,[Drawing.Imaging.ImageLockMode]::ReadOnly,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
        $source=New-Object byte[] ($locked.Stride*$bitmap.Height)
        [Runtime.InteropServices.Marshal]::Copy($locked.Scan0,$source,0,$source.Length)
    } finally {$bitmap.UnlockBits($locked)}
    $mask=New-Object byte[] ($width*$height)
    for($y=0;$y -lt $height;$y++){for($x=0;$x -lt $width;$x++){
        $sum=0
        for($dy=0;$dy -lt $scale;$dy++){$row=($y*$scale+$dy)*$locked.Stride+$x*$scale*4
            for($dx=0;$dx -lt $scale;$dx++){$sum+=$source[$row+$dx*4+1]}}
        $mask[$y*$width+$x]=[byte][math]::Round($sum/($scale*$scale))
    }}
} finally {$format.Dispose();$brush.Dispose();$family.Dispose();$graphics.Dispose();$bitmap.Dispose()}
$maskPath=Join-Path ([IO.Path]::GetTempPath()) ('lovis-pedestal-label-'+[guid]::NewGuid().ToString('N')+'.mask')
[IO.File]::WriteAllBytes($maskPath,$mask)
try {
    $script=Join-Path $PSScriptRoot 'Build-PedestalLabel.cjs'
    $node=Get-Command node.exe -ErrorAction SilentlyContinue
    if($node){& $node.Source $script $SourceKtx2 $maskPath}else{
        $code=Join-Path $env:LOCALAPPDATA 'Programs\Microsoft VS Code\Code.exe'
        $env:ELECTRON_RUN_AS_NODE='1'
        $process=Start-Process -FilePath $code -ArgumentList ('"'+$script+'"'),('"'+$SourceKtx2+'"'),('"'+$maskPath+'"') `
            -NoNewWindow -Wait -PassThru
        if($process.ExitCode){throw "Pedestal label build failed: $($process.ExitCode)"}
    }
    if($LASTEXITCODE){throw "Pedestal label build failed: $LASTEXITCODE"}
} finally {Remove-Item -LiteralPath $maskPath -ErrorAction SilentlyContinue}
