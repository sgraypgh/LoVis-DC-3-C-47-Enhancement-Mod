param([Parameter(Mandatory=$true)][string]$OutputPath,[switch]$Oxygen,[switch]$FireWarning,[string]$Inop,[switch]$Streamer,[string]$Label)
$ErrorActionPreference='Stop'
if(@(@($Oxygen.IsPresent,$FireWarning.IsPresent,[bool]$Inop,$Streamer.IsPresent,[bool]$Label) | Where-Object {$_}).Count -gt 1){throw 'Select only one artwork type.'}
Add-Type -AssemblyName System.Drawing
$width=if($Streamer){1024}else{512}
$height=256
$bitmap=New-Object Drawing.Bitmap -ArgumentList $width,$height
$graphics=[Drawing.Graphics]::FromImage($bitmap)
if($Streamer) {
    # Draw at the ribbon's true 0.75 m x 0.06 m proportions, then squeeze to the texture; UV u runs down the ribbon.
    $wide=New-Object Drawing.Bitmap -ArgumentList 3200,256
    $canvas=[Drawing.Graphics]::FromImage($wide)
    $cloth=New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(200,12,10))
    $white=New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(240,238,230))
    $letters=New-Object Drawing.Font -ArgumentList 'Arial',120,([Drawing.FontStyle]::Bold),([Drawing.GraphicsUnit]::Pixel)
    $center=New-Object Drawing.StringFormat
    try {
        $canvas.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $canvas.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
        $canvas.FillRectangle($cloth,0,0,3200,256)
        $canvas.FillRectangle($white,0,14,3200,10)
        $canvas.FillRectangle($white,0,232,3200,10)
        $center.Alignment=[Drawing.StringAlignment]::Center
        $center.LineAlignment=[Drawing.StringAlignment]::Center
        $canvas.DrawString('REMOVE BEFORE FLIGHT',$letters,$white,(New-Object Drawing.RectangleF -ArgumentList 300,0,2600,256),$center)
        $graphics.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode=[Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.DrawImage($wide,(New-Object Drawing.Rectangle -ArgumentList 0,0,$width,$height))
    } finally {$center.Dispose();$letters.Dispose();$white.Dispose();$cloth.Dispose();$canvas.Dispose();$wide.Dispose()}
}
$backgroundColor=if($FireWarning -or $Label){[Drawing.Color]::FromArgb(22,22,22)}else{[Drawing.Color]::FromArgb(145,15,12)}
$background=New-Object Drawing.SolidBrush $backgroundColor
$ink=[Drawing.Color]::FromArgb(232,226,207)
$inkChannels=@($ink.R,$ink.G,$ink.B)
$lettering=New-Object Drawing.SolidBrush $ink
$border=New-Object Drawing.Pen ([Drawing.Color]::FromArgb(232,226,207)),6
$fontSize=if($FireWarning){60}elseif($Label){52}else{40}
$font=New-Object Drawing.Font -ArgumentList 'Arial Narrow',$fontSize,([Drawing.FontStyle]::Bold),([Drawing.GraphicsUnit]::Pixel)
$format=New-Object Drawing.StringFormat
try {
    $graphics.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    if($Streamer) {
    } elseif($FireWarning) {
        $graphics.Clear([Drawing.Color]::Transparent)
        $format.Alignment=[Drawing.StringAlignment]::Near
        $graphics.ScaleTransform(0.4,1)
        foreach($entry in @(@('FIRE',76,58),@('TEST',76,130),@('ENG 1',247,94),@('ENG 2',417,94))) {
            $rect=New-Object Drawing.RectangleF -ArgumentList ([single]($entry[1]/0.4)),([single]$entry[2]),237.5,72
            $graphics.DrawString([string]$entry[0],$font,$lettering,$rect,$format)
        }
    } else {
        $graphics.FillRectangle($background,0,0,$width,$height)
        $graphics.DrawRectangle($border,4,4,$width-8,$height-8)
        $format.Alignment=[Drawing.StringAlignment]::Center
        $lines=if($Label){$parts=$Label.Split('|');@(@($parts[0],50),@($parts[1],135))}elseif($Inop){@(@($Inop,60),@('INOPERATIVE',135))}elseif($Oxygen){@(@('OXYGEN SYSTEM',60),@('INOPERATIVE',135))}else{
            @(@('WARNING',27),@('HIGH BLOWER INOP',92),@('LOCKED IN LOW',157))
        }
        foreach($line in $lines){
            $rect=New-Object Drawing.RectangleF -ArgumentList 10,([single]$line[1]),492,58
            $graphics.DrawString([string]$line[0],$font,$lettering,$rect,$format)
        }
    }
    $rect=New-Object Drawing.Rectangle -ArgumentList 0,0,$width,$height
    $locked=$bitmap.LockBits($rect,[Drawing.Imaging.ImageLockMode]::ReadOnly,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
        $source=New-Object byte[] ($locked.Stride*$height)
        [Runtime.InteropServices.Marshal]::Copy($locked.Scan0,$source,0,$source.Length)
        $output=New-Object byte[] ($width*$height*8)
        for($y=0;$y -lt $height;$y++){
            for($x=0;$x -lt $width;$x++){
                $s=$y*$locked.Stride+$x*4
                $d=($y*$width+$x)*8
                foreach($pair in @(@(2,0),@(1,2),@(0,4),@(3,6))){
                    $value=$source[$s+$pair[0]]
                    if($FireWarning -and $pair[1] -ne 6) {
                        $value=$inkChannels[$pair[1]/2]
                    }
                    $output[$d+$pair[1]]=$value
                    $output[$d+$pair[1]+1]=$value
                }
            }
        }
        [IO.File]::WriteAllBytes($OutputPath,$output)
    } finally {$bitmap.UnlockBits($locked)}
} finally {
    $format.Dispose();$font.Dispose();$border.Dispose();$lettering.Dispose()
    $background.Dispose();$graphics.Dispose();$bitmap.Dispose()
}
