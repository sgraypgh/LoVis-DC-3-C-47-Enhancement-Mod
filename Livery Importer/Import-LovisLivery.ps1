param(
    [string]$LiveryPath,
    [string]$DestinationRoot,
    [ValidateSet('DST','DC3','DC-3','C47','C-47','C53','C-53','R4D','Dakota')][string]$Airframe,
    [ValidateSet('Auto','Pax','PaxRight','PaxCargo','Cargo')][string]$Body = 'Auto',
    [ValidateSet('Auto','Classic','Retrofit')][string]$Cockpit = 'Auto',
    [Alias('Configuration')]
    [ValidateSet('Standard','VIP','Cargo','Troop','21-Seat','28-Seat','Sleeper')][string[]]$Configurations = @('Standard'),
    [switch]$Install,
    [string]$BasePackagePath,
    [string]$BackupRoot,
    [string]$ThumbnailPath
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'Livery-Common.ps1')
$interactive = -not $LiveryPath -or -not $Airframe

function Get-Hash([string]$Text) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        return (($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Text)) |
            ForEach-Object { $_.ToString('x2') }) -join '')
    } finally { $sha.Dispose() }
}

function Get-Slug([string]$Text) {
    $slug = ($Text.ToLowerInvariant() -replace '[^a-z0-9]+','-').Trim('-')
    if (-not $slug -or $slug.Length -gt 100) { throw "Cannot create a readable package name from: $Text" }
    return $slug
}

function Read-Sections([string]$Path) {
    $sections = @()
    $section = $null
    foreach ($line in [IO.File]::ReadAllLines($Path)) {
        if ($line -match '^\s*\[([^\]]+)\]\s*(?:;.*)?$') {
            $section = [pscustomobject]@{ Name = $Matches[1]; Values = @{} }
            $sections += $section
        } elseif ($null -ne $section -and $line -match '^\s*([^;=\s]+)\s*=\s*(.*?)\s*$') {
            $key = $Matches[1].ToLowerInvariant()
            $raw = $Matches[2]
            if ($section.Values.ContainsKey($key)) {
                if ($key -in @('title','model','texture','base_container')) {
                    throw "Duplicate $key in $Path [$($section.Name)]."
                }
                Write-Warning "Duplicate optional $key in $Path [$($section.Name)]; using the last value."
            }
            if ($raw.StartsWith('"')) {
                if ($raw -notmatch '^"([^"]*)"\s*(?:;.*)?$') {
                    if ($key -in @('title','model','texture','base_container','ui_variation','ui_type')) {
                        throw "Invalid quoted value for $key in $Path."
                    }
                    Write-Warning "Ignoring invalid optional $key in $Path."
                    continue
                }
                $value = $Matches[1]
            } else {
                $value = ($raw -split ';', 2)[0].Trim()
            }
            $section.Values[$key] = $value
        }
    }
    return $sections
}

function Get-Value($Section, [string]$Name) {
    if ($Section.Values.ContainsKey($Name)) { return [string]$Section.Values[$Name] }
    return ''
}

function Write-Utf8([string]$Path, [string]$Text) {
    [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false)))
}

function Copy-LiveryThumbnails([string]$Source, [string]$Target, [string[]]$FallbackSource) {
    $files = @()
    $names = @{}
    foreach ($directory in @($Source) + @($FallbackSource) | Where-Object { $_ } | Select-Object -Unique) {
        foreach ($file in Get-ChildItem -LiteralPath $directory -File | Where-Object {
            $_.Name -match '^thumbnail(?:_[a-z0-9]+)?\.(?:png|jpe?g)$'
        }) {
            if (-not $names.ContainsKey($file.Name)) {
                $names[$file.Name] = $true
                $files += $file
            }
        }
    }
    foreach ($file in $files) {
        if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Linked thumbnail assets are not supported: $($file.FullName)"
        }
        $destination = Join-Path $Target $file.Name
        if (-not (Test-Path -LiteralPath $destination)) {
            Copy-Item -LiteralPath $file.FullName -Destination $destination
        }
    }
    $main = Join-Path $Target 'thumbnail.png'
    if (-not (Test-Path -LiteralPath $main -PathType Leaf)) {
        $jpg = @($files | Where-Object { $_.Name -match '^thumbnail\.jpe?g$' })
        if ($jpg.Count -gt 1) { throw "Ambiguous main thumbnail in $Source" }
        if ($jpg.Count -eq 1) {
            Add-Type -AssemblyName System.Drawing
            $image = [Drawing.Image]::FromFile($jpg[0].FullName)
            try { $image.Save($main, [Drawing.Imaging.ImageFormat]::Png) }
            finally { $image.Dispose() }
        }
    }
    if (-not (Test-Path -LiteralPath $main -PathType Leaf) -and $Install) {
        if (-not $ThumbnailPath -and $interactive) {
            $dialog = New-Object System.Windows.Forms.OpenFileDialog
            $dialog.Title = 'This livery has no thumbnail. Choose its preview picture.'
            $dialog.Filter = 'Preview pictures (*.png;*.jpg;*.jpeg)|*.png;*.jpg;*.jpeg'
            try {
                if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
                    throw 'Livery import cancelled: a thumbnail is required.'
                }
                $script:ThumbnailPath = $dialog.FileName
            } finally { $dialog.Dispose() }
        }
        if (-not $ThumbnailPath -or -not (Test-Path -LiteralPath $ThumbnailPath -PathType Leaf)) {
            throw "No thumbnail found for $Source. Select a PNG or JPG preview with -ThumbnailPath."
        }
        $preview = Get-Item -LiteralPath $ThumbnailPath
        if ($preview.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Linked thumbnail assets are not supported: $ThumbnailPath"
        }
        if ($preview.Extension -ieq '.png') {
            Copy-Item -LiteralPath $preview.FullName -Destination $main
        } elseif ($preview.Extension -match '^(?i)\.jpe?g$') {
            Add-Type -AssemblyName System.Drawing
            $image = [Drawing.Image]::FromFile($preview.FullName)
            try { $image.Save($main, [Drawing.Imaging.ImageFormat]::Png) }
            finally { $image.Dispose() }
        } else { throw 'The selected thumbnail must be a PNG or JPG picture.' }
    }
    foreach ($name in @('thumbnail_button.png','thumbnail_side.png')) {
        $preview = Join-Path $Target $name
        if ((Test-Path -LiteralPath $main -PathType Leaf) -and -not (Test-Path -LiteralPath $preview -PathType Leaf)) {
            Copy-Item -LiteralPath $main -Destination $preview
        }
    }
    if (-not (Test-Path -LiteralPath $main -PathType Leaf)) {
        Write-Warning "No main thumbnail found in $Source; the simulator may show a placeholder."
    }
}

function Copy-Texture([string]$Source, [string]$Target, [string]$PackageRoot,
    $Copied, $Pending) {
    $sourcePath = (Resolve-Path -LiteralPath $Source).ProviderPath
    $rootPath = [IO.Path]::GetFullPath($PackageRoot).TrimEnd('\') + '\'
    if (-not $sourcePath.StartsWith($rootPath, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Texture directory is outside the chosen livery package: $sourcePath"
    }
    if ((Get-Item -LiteralPath $sourcePath).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Linked texture directories are not supported: $sourcePath"
    }
    if ($Copied.ContainsKey($sourcePath)) { return $Copied[$sourcePath] }
    $name = if ($Copied.Count -eq 0) { 'texture.Lovis' } else { 'texture.LovisFallback' + $Copied.Count }
    $Copied[$sourcePath] = $name
    $destination = Join-Path $Target $name
    New-Item -ItemType Directory -Path $destination | Out-Null
    $Pending.Add([pscustomobject]@{ Source = $sourcePath; Destination = $destination }) | Out-Null
    return $name
}

function Copy-Textures([string]$Source, [string]$Target, [string]$PackageRoot) {
    $copied = @{}
    $pending = New-Object System.Collections.ArrayList
    [void](Copy-Texture $Source $Target $PackageRoot $copied $pending)
    for ($index = 0; $index -lt $pending.Count; $index++) {
        $job = $pending[$index]
        foreach ($item in Get-ChildItem -LiteralPath $job.Source -Recurse -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "Linked texture assets are not supported: $($item.FullName)"
            }
            if ($item.PSIsContainer -or $item.Name -ieq 'texture.cfg') { continue }
            if ($item.Name -notmatch '(?i)\.(?:dds|ktx2|png|jpg|jpeg|bmp|pngdds)(?:\.json)?$') { continue }
            $relative = $item.FullName.Substring($job.Source.Length).TrimStart('\')
            $destination = Join-Path $job.Destination $relative
            $parent = Split-Path $destination -Parent
            if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
            Copy-Item -LiteralPath $item.FullName -Destination $destination
        }
        $fallbacks = @()
        $cfg = Join-Path $job.Source 'texture.cfg'
        if (Test-Path -LiteralPath $cfg -PathType Leaf) {
            $sections = @(Read-Sections $cfg | Where-Object { $_.Name -ieq 'fltsim' })
            if ($sections.Count -ne 1) { throw "Expected one [fltsim] section in $cfg." }
            $keys = @($sections[0].Values.Keys | Where-Object { $_ -match '^fallback\.\d+$' } |
                Sort-Object { [int]($_ -replace '^fallback\.', '') })
            foreach ($key in $keys) {
                $value = $sections[0].Values[$key].Trim()
                if (-not $value -or [IO.Path]::IsPathRooted($value) -or $value -match '[/:\x00-\x1f]') {
                    throw "Invalid texture fallback in $cfg : $value"
                }
                $resolved = [IO.Path]::GetFullPath((Join-Path $job.Source $value))
                $root = [IO.Path]::GetFullPath($PackageRoot).TrimEnd('\') + '\'
                if ((Test-Path -LiteralPath $resolved -PathType Container) -and
                    $resolved.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
                    $alias = Copy-Texture $resolved $Target $PackageRoot $copied $pending
                    $fallbacks += '..\' + $alias
                } elseif ($value -match '^\.\.\\\.\.\\(douglas-dc3|douglas-dc3-livery-PLmetal|douglas-dc3-livery-oledusty|douglas-dc3-livery-worldtravel|douglas-dc3-livery-redyellow)\\texture(?:\.[^\\]+)?$') {
                    $fallbacks += $value
                } else {
                    throw "Texture fallback is not in this package or a known stock container: $value ($cfg)"
                }
            }
        }
        $fallbacks = @('..\..\lovis-dc3\texture') + $fallbacks
        if ($fallbacks -notcontains '..\..\douglas-dc3\texture') {
            $fallbacks += '..\..\douglas-dc3\texture'
        }
        $lines = @('[fltsim]')
        for ($i = 0; $i -lt $fallbacks.Count; $i++) { $lines += "fallback.$($i + 1)=$($fallbacks[$i])" }
        Write-Utf8 (Join-Path $job.Destination 'texture.cfg') (($lines -join "`r`n") + "`r`n")
    }
}

function Link-Textures([string]$Source, [string]$Target, [string]$PackageRoot) {
    $airplanes = [IO.Path]::GetFullPath((Join-Path $PackageRoot 'SimObjects\Airplanes')).TrimEnd('\') + '\'
    $visited = @{}
    $fallbacks = New-Object System.Collections.ArrayList
    [void]$fallbacks.Add('..\..\lovis-dc3\texture')
    function Add-TextureReference([string]$directory) {
        if ($visited.ContainsKey($directory)) { return }
        $visited[$directory] = $true
        if (-not $directory.StartsWith($airplanes, [StringComparison]::OrdinalIgnoreCase) -or
            ((Get-Item -LiteralPath $directory).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Cannot reference texture outside the original livery aircraft folders: $directory"
        }
        $relative = $directory.Substring($airplanes.Length)
        if ($relative -notmatch '^[^\\]+\\texture(?:\.[^\\]+)?$') {
            throw "Cannot reference nonstandard livery texture folder: $directory"
        }
        [void]$fallbacks.Add('..\..\' + $relative)
        $cfg = Join-Path $directory 'texture.cfg'
        if (-not (Test-Path -LiteralPath $cfg -PathType Leaf)) { return }
        $sections = @(Read-Sections $cfg | Where-Object { $_.Name -ieq 'fltsim' })
        if ($sections.Count -ne 1) { throw "Expected one [fltsim] section in $cfg." }
        $keys = @($sections[0].Values.Keys | Where-Object { $_ -match '^fallback\.\d+$' } |
            Sort-Object { [int]($_ -replace '^fallback\.', '') })
        foreach ($key in $keys) {
            $value = $sections[0].Values[$key].Trim()
            if (-not $value -or [IO.Path]::IsPathRooted($value) -or $value -match '[/:\x00-\x1f]') {
                throw "Invalid texture fallback in $cfg : $value"
            }
            $resolved = [IO.Path]::GetFullPath((Join-Path $directory $value))
            if ((Test-Path -LiteralPath $resolved -PathType Container) -and
                $resolved.StartsWith($airplanes, [StringComparison]::OrdinalIgnoreCase)) {
                Add-TextureReference $resolved
            } elseif ($value -match '^\.\.\\\.\.\\(douglas-dc3|douglas-dc3-livery-PLmetal|douglas-dc3-livery-oledusty|douglas-dc3-livery-worldtravel|douglas-dc3-livery-redyellow)\\texture(?:\.[^\\]+)?$') {
                if (-not $fallbacks.Contains($value)) { [void]$fallbacks.Add($value) }
            } else {
                throw "Texture fallback is not in this package or a known stock container: $value ($cfg)"
            }
        }
    }
    Add-TextureReference ((Resolve-Path -LiteralPath $Source).ProviderPath)
    if (-not $fallbacks.Contains('..\..\douglas-dc3\texture')) {
        [void]$fallbacks.Add('..\..\douglas-dc3\texture')
    }
    $texture = Join-Path $Target 'texture.Lovis'
    New-Item -ItemType Directory -Path $texture | Out-Null
    $lines = @('[fltsim]')
    for ($i = 0; $i -lt $fallbacks.Count; $i++) { $lines += "fallback.$($i + 1)=$($fallbacks[$i])" }
    Write-Utf8 (Join-Path $texture 'texture.cfg') (($lines -join "`r`n") + "`r`n")
}

function Get-ModelInfo($Section, [string]$Container) {
    $model = Get-Value $Section 'model'
    $modelText = $model
    if ($model -notmatch '[\\/:]') {
        $directory = if ($model) { 'model.' + $model } else { 'model' }
        $cfg = Join-Path $Container ($directory + '\model.cfg')
        if (Test-Path -LiteralPath $cfg -PathType Leaf) { $modelText += "`n" + [IO.File]::ReadAllText($cfg) }
    }
    $description = $modelText + ' ' + (Get-Value $Section 'title') + ' ' +
        (Get-Value $Section 'ui_variation') + ' ' + (Get-Value $Section 'ui_type')
    $bodyName = if ($Airframe -eq 'C47' -and $Configuration -eq 'VIP') { 'PaxCargo' }
        elseif ($Configuration -eq 'Standard') { $Body }
        elseif ($Configuration -in @('Cargo','Troop')) { 'Cargo' }
        else { 'Pax' }
    if ($bodyName -eq 'Auto') {
        if ($modelText -match '(?i)paxrightdoor|paxr|bluestripe') { $bodyName = 'PaxRight' }
        elseif ($modelText -match '(?i)paxcargo') { $bodyName = 'PaxCargo' }
        elseif ($modelText -match '(?i)cargo|oledusty') { $bodyName = 'Cargo' }
        elseif ($modelText -match '(?i)pax|plmetal|worldtravel') { $bodyName = 'Pax' }
        elseif ($interactive) {
            $choice = [System.Windows.Forms.MessageBox]::Show(
                "Choose the original exterior for '$((Get-Value $Section 'title'))': Yes for passenger, No for cargo.",
                'LoVis livery model', [System.Windows.Forms.MessageBoxButtons]::YesNoCancel)
            if ($choice -eq [System.Windows.Forms.DialogResult]::Cancel) { throw 'Livery import cancelled.' }
            $bodyName = if ($choice -eq [System.Windows.Forms.DialogResult]::Yes) { 'Pax' } else { 'Cargo' }
        } else { throw "Cannot identify the model for '$((Get-Value $Section 'title'))'. Specify -Body Pax, PaxRight, PaxCargo or Cargo." }
    }
    $cockpitName = $Cockpit
    if ($cockpitName -eq 'Auto') {
        $explicit = (Get-Value $Section 'title') + ' ' + (Get-Value $Section 'ui_variation')
        $classicNamed = $explicit -match '(?i)\bclassic\b'
        $retrofitNamed = $explicit -match '(?i)\bretrofit\b'
        if ($classicNamed -and $retrofitNamed) {
            throw "Conflicting cockpit names for '$((Get-Value $Section 'title'))'. Specify -Cockpit explicitly."
        } elseif ($classicNamed) {
            $cockpitName = 'Classic'
        } elseif ($retrofitNamed) {
            $cockpitName = 'Retrofit'
        } elseif ($description -match '(?i)advanced|model\.(?:paxleftdoor|paxcargo|cargo)mod|ui_model_mod') {
            $cockpitName = 'Retrofit'
        } elseif ($description -match '(?i)model\.(?:paxleftdoor|paxrightdoor|paxcargo|cargo)[\\/]|ui_model(?:\s|$)') {
            $cockpitName = 'Classic'
        } elseif ($interactive) {
            $choice = [System.Windows.Forms.MessageBox]::Show(
                "Choose the cockpit for '$((Get-Value $Section 'title'))': Yes for Retrofit, No for Classic.",
                'LoVis livery cockpit', [System.Windows.Forms.MessageBoxButtons]::YesNoCancel)
            if ($choice -eq [System.Windows.Forms.DialogResult]::Cancel) { throw 'Livery import cancelled.' }
            $cockpitName = if ($choice -eq [System.Windows.Forms.DialogResult]::Yes) { 'Retrofit' } else { 'Classic' }
        } else {
            throw "Cannot identify the cockpit for '$((Get-Value $Section 'title'))'. Specify -Cockpit Classic or -Cockpit Retrofit."
        }
    }
    if ($bodyName -eq 'PaxRight' -and $cockpitName -eq 'Retrofit' -and $Configuration -eq 'Standard') {
        throw 'A right-door Retrofit cockpit model is not available in the supported Duckworks base.'
    }
    return [pscustomobject]@{ Body = $bodyName; Cockpit = $cockpitName }
}

if ($MyInvocation.InvocationName -eq '.') { return }

if ($Install) {
    if (@(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue).Count) {
        throw 'Close MSFS before importing liveries.'
    }
    if ($PSBoundParameters.ContainsKey('DestinationRoot')) {
        throw 'The guided installer manages its temporary working folder automatically.'
    }
    if (-not $BasePackagePath) {
        $BasePackagePath = Split-Path $PSScriptRoot -Parent
        if (-not (Test-Path -LiteralPath (Join-Path $BasePackagePath 'SimObjects\Airplanes\lovis-dc3\aircraft.cfg') -PathType Leaf)) {
            Add-Type -AssemblyName System.Windows.Forms
            $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
            $dialog.Description = 'Select your installed LoVis aircraft package folder'
            try {
                if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
                $BasePackagePath = $dialog.SelectedPath
            } finally { $dialog.Dispose() }
        }
    }
    $BasePackagePath = (Resolve-Path -LiteralPath $BasePackagePath).ProviderPath.TrimEnd('\')
    $explorerRoots = @($BasePackagePath)
    $explorerExactPaths = @()
    $communityRoot = Split-Path $BasePackagePath -Parent
    if ((Split-Path $communityRoot -Leaf) -ieq 'Community') { $explorerExactPaths += $communityRoot }
    $baseDirectory = Get-Item -LiteralPath $BasePackagePath
    if ($baseDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        $targets = @($baseDirectory.Target)
        if ($targets.Count -ne 1 -or -not $targets[0]) {
            throw 'Cannot resolve the LoVis package shortcut. Select its real folder.'
        }
        $BasePackagePath = (Resolve-Path -LiteralPath $targets[0]).ProviderPath.TrimEnd('\')
    }
    $explorerRoots += $BasePackagePath
    if (-not (Test-Path -LiteralPath (Join-Path $BasePackagePath 'SimObjects\Airplanes\lovis-dc3\aircraft.cfg') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $BasePackagePath 'manifest.json') -PathType Leaf)) {
        throw 'Select the installed LoVis aircraft package, not Community or a livery folder.'
    }
    if (-not $BackupRoot) {
        $documents = [Environment]::GetFolderPath([Environment+SpecialFolder]::MyDocuments)
        if (-not $documents) { throw 'Windows could not locate your Documents folder for backups.' }
        $BackupRoot = Join-Path $documents 'LoVis Livery Backups'
    }
    $DestinationRoot = Join-Path ([IO.Path]::GetTempPath()) ('lovis-guided-import-' + [Guid]::NewGuid().ToString('N'))
    Write-Host 'LoVis livery import: choose the paint, aircraft and loading configuration.'
    Write-Host 'Thumbnails, installation and backups are handled automatically.'
}

if (-not $LiveryPath -or -not $Airframe) {
    Add-Type -AssemblyName System.Windows.Forms
    if (-not $LiveryPath) {
        $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
        $dialog.Description = 'Select the original livery package folder'
        if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
        $LiveryPath = $dialog.SelectedPath
    }
    if (-not $Airframe) {
        $form = New-Object System.Windows.Forms.Form
        $form.Text = 'LoVis aircraft designation'
        $form.Width = 380; $form.Height = 150
        $form.StartPosition = 'CenterScreen'
        $list = New-Object System.Windows.Forms.ComboBox
        $list.DropDownStyle = [System.Windows.Forms.ComboBoxStyle]::DropDownList
        $list.Left = 15; $list.Top = 15; $list.Width = 330
        [void]$list.Items.AddRange(@('DST','DC-3','C-47','C-53','R4D','Dakota'))
        $list.SelectedIndex = 1
        $ok = New-Object System.Windows.Forms.Button
        $ok.Text = 'Next'; $ok.Left = 180; $ok.Top = 55
        $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
        $cancel = New-Object System.Windows.Forms.Button
        $cancel.Text = 'Cancel'; $cancel.Left = 270; $cancel.Top = 55
        $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
        $form.Controls.AddRange(@($list,$ok,$cancel))
        $form.AcceptButton = $ok; $form.CancelButton = $cancel
        try {
            if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
            $Airframe = ([string]$list.SelectedItem).Replace('-', '')
        } finally { $form.Dispose() }
    }
}
$designation = switch ($Airframe.Replace('-', '').ToUpperInvariant()) {
    'DST' { 'DST' }
    'DC3' { 'DC-3' }
    'C47' { 'C-47' }
    'C53' { 'C-53' }
    'R4D' { 'R4D' }
    'DAKOTA' { 'Dakota' }
    default { throw "Unsupported aircraft designation: $Airframe" }
}
$Airframe = if ($designation -in @('DST','DC-3')) { 'DC3' } else { 'C47' }
$familyType = if ($Airframe -eq 'C47') { 'LoVis C-47' } else { 'LoVis DC-3' }
$uiType = 'LoVis ' + $designation
if (-not $DestinationRoot) {
    if (-not $interactive) { throw 'Specify -DestinationRoot as an inactive livery staging directory.' }
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'Select an inactive livery staging directory outside the active MSFS Community folder'
    if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
    $DestinationRoot = $dialog.SelectedPath
}
if ($interactive -and -not $PSBoundParameters.ContainsKey('Configurations')) {
    Add-Type -AssemblyName System.Windows.Forms
    $form = New-Object System.Windows.Forms.Form
    $form.Text = "LoVis $Airframe loading configurations"
    $form.Width = 380; $form.Height = 245
    $form.StartPosition = 'CenterScreen'
    $label = New-Object System.Windows.Forms.Label
    $label.Text = 'Check one or more configurations:'
    $label.Left = 15; $label.Top = 15; $label.Width = 330
    $list = New-Object System.Windows.Forms.CheckedListBox
    $list.CheckOnClick = $true
    $list.Left = 15; $list.Top = 38; $list.Width = 330; $list.Height = 125
    $options = if ($Airframe -eq 'C47') { @('VIP','Cargo','Troop') } else { @('Standard','Cargo','21-Seat','28-Seat','Sleeper') }
    [void]$list.Items.AddRange($options)
    $list.SetItemChecked(0, $true)
    $ok = New-Object System.Windows.Forms.Button
    $ok.Text = 'Import'; $ok.Left = 180; $ok.Top = 170
    $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
    $cancel = New-Object System.Windows.Forms.Button
    $cancel.Text = 'Cancel'; $cancel.Left = 270; $cancel.Top = 170
    $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
    $form.Controls.AddRange(@($label,$list,$ok,$cancel))
    $form.AcceptButton = $ok; $form.CancelButton = $cancel
    $form.Add_FormClosing({
        param($sender, $eventArgs)
        if ($sender.DialogResult -eq [System.Windows.Forms.DialogResult]::OK -and $list.CheckedItems.Count -eq 0) {
            [void][System.Windows.Forms.MessageBox]::Show('Select at least one loading configuration.', 'LoVis livery import')
            $eventArgs.Cancel = $true
        }
    })
    try {
        if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
        $Configurations = @($list.CheckedItems | ForEach-Object { [string]$_ })
    } finally { $form.Dispose() }
}
if ($Configurations.Count -eq 0) { throw 'Select at least one loading configuration.' }
$selectedConfigurations = @()
foreach ($configuration in $Configurations) {
    if (($Airframe -eq 'DC3' -and $configuration -in @('VIP','Troop')) -or
        ($Airframe -eq 'C47' -and $configuration -in @('21-Seat','28-Seat','Sleeper'))) {
        throw "Configuration $configuration is not available for $Airframe."
    }
    if ($Airframe -eq 'C47' -and $configuration -eq 'Standard') { $configuration = 'VIP' }
    if ($Airframe -eq 'C47' -and $configuration -eq 'VIP' -and $Body -notin @('Auto','PaxCargo')) {
        throw 'The C-47 VIP configuration requires the passenger-capable PaxCargo model.'
    }
    if ($configuration -in $selectedConfigurations) {
        throw "Duplicate loading configuration: $configuration"
    }
    $selectedConfigurations += $configuration
}

$sourceRoot = (Resolve-Path -LiteralPath $LiveryPath).ProviderPath
$outputRoot = if ($Install) { [IO.Path]::GetFullPath($DestinationRoot) }
    else { (Resolve-Path -LiteralPath $DestinationRoot).ProviderPath }
if (-not (Test-Path -LiteralPath $sourceRoot -PathType Container) -or
    (-not $Install -and -not (Test-Path -LiteralPath $outputRoot -PathType Container))) { throw 'Source and destination must be directories.' }
if ($outputRoot.StartsWith($sourceRoot.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase) -or
    $outputRoot.Equals($sourceRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The destination must not be inside the original livery package.'
}
if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot 'SimObjects\Airplanes') -PathType Container) -and
    -not (Test-Path -LiteralPath (Join-Path $sourceRoot 'aircraft.cfg') -PathType Leaf)) {
    $candidates = @(Get-ChildItem -LiteralPath $sourceRoot -Directory -Force | Where-Object {
        -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
        ((Test-Path -LiteralPath (Join-Path $_.FullName 'SimObjects\Airplanes') -PathType Container) -or
         (Test-Path -LiteralPath (Join-Path $_.FullName 'aircraft.cfg') -PathType Leaf))
    })
    if ($candidates.Count -gt 1) {
        throw "Multiple livery packages found in $sourceRoot. Select the specific package folder."
    }
    if ($candidates.Count -eq 1) {
        $sourceRoot = $candidates[0].FullName
        Write-Host "Using nested livery package: $sourceRoot"
    }
}
$airplanes = Join-Path $sourceRoot 'SimObjects\Airplanes'
if (Test-Path -LiteralPath $airplanes -PathType Container) {
    $configs = @(Get-ChildItem -LiteralPath $airplanes -Directory | ForEach-Object {
        $cfg = Join-Path $_.FullName 'aircraft.cfg'
        if (Test-Path -LiteralPath $cfg -PathType Leaf) { Get-Item -LiteralPath $cfg }
    })
} elseif (Test-Path -LiteralPath (Join-Path $sourceRoot 'aircraft.cfg') -PathType Leaf) {
    $configs = @(Get-Item -LiteralPath (Join-Path $sourceRoot 'aircraft.cfg'))
} else {
    throw "No livery package found in $sourceRoot. Select the folder containing SimObjects\Airplanes or aircraft.cfg."
}
if ($configs.Count -eq 0) { throw 'No livery aircraft.cfg files were found.' }
$packageName = 'lovis-livery-' + $Airframe.ToLowerInvariant()
$destination = Join-Path $outputRoot $packageName
$staging = Join-Path $outputRoot ('.lovis-import-' + [Guid]::NewGuid().ToString('N'))
if ($Install) { New-Item -ItemType Directory -Path $outputRoot | Out-Null }
New-Item -ItemType Directory -Path $staging | Out-Null
try {
    if (Test-Path -LiteralPath $destination) {
        if (-not (Test-Path -LiteralPath $destination -PathType Container)) {
            throw "Existing consolidated package is not a directory: $destination"
        }
        foreach ($item in Get-ChildItem -LiteralPath $destination -Force -Recurse) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "Linked consolidated package assets are not supported: $($item.FullName)"
            }
        }
        Get-ChildItem -LiteralPath $destination -Force | Where-Object { $_.Name -notin @('manifest.json','layout.json') } |
            Copy-Item -Destination $staging -Recurse
    }
    $titles = @{}
    foreach ($package in Get-ChildItem -LiteralPath $outputRoot -Directory -Filter 'lovis-livery-*') {
        $existingAirplanes = Join-Path $package.FullName 'SimObjects\Airplanes'
        if (-not (Test-Path -LiteralPath $existingAirplanes -PathType Container)) {
            throw "Existing imported package has no aircraft directory: $($package.FullName)"
        }
        foreach ($existingCfg in Get-ChildItem -LiteralPath $existingAirplanes -Recurse -Filter 'aircraft.cfg' -File) {
            foreach ($existingSection in @(Read-Sections $existingCfg.FullName | Where-Object { $_.Name -match '^FLTSIM\.\d+$' })) {
                $existingTitle = Get-Value $existingSection 'title'
                if (-not $existingTitle) { throw "Missing title in $($existingCfg.FullName)." }
                $titles[$existingTitle] = $true
            }
        }
    }
    $count = 0
    foreach ($cfg in $configs) {
        $allSections = @(Read-Sections $cfg.FullName)
        $variationSections = @($allSections | Where-Object { $_.Name -ieq 'VARIATION' })
        if ($variationSections.Count -ne 1 -or
            (Get-Value $variationSections[0] 'base_container') -notmatch '^(?i)\.\.\\douglas-dc3$') {
            Write-Warning "Skipping non-Duckworks DC-3 container: $($cfg.DirectoryName)"
            continue
        }
        $sections = @($allSections | Where-Object { $_.Name -match '^FLTSIM\.\d+$' })
        if ($sections.Count -eq 0) { throw "No livery variations in $($cfg.FullName)." }
        foreach ($section in $sections) {
            foreach ($Configuration in $selectedConfigurations) {
                $originalTitle = Get-Value $section 'title'
                $texture = Get-Value $section 'texture'
                if (-not $originalTitle -or $originalTitle -match '[\x00-\x1f"]' -or
                    $texture -match '[\\/:*?"<>|\x00-\x1f]' -or $texture -in @('.', '..')) {
                    throw "Invalid title or texture in $($cfg.FullName) [$($section.Name)]."
                }
                $model = Get-ModelInfo $section $cfg.DirectoryName
                $identityParts = @('LoVis import v1', $Airframe, $model.Cockpit, $originalTitle)
                if ($uiType -ne $familyType) { $identityParts += $designation }
                if ($Configuration -ne 'Standard') { $identityParts += $Configuration }
                $hash = Get-Hash ($identityParts | ConvertTo-Json -Compress)
                $textureDir = if ($texture) { 'texture.' + $texture } else { 'texture' }
                $texturePath = Join-Path $cfg.DirectoryName $textureDir
                if (-not (Test-Path -LiteralPath $texturePath -PathType Container)) {
                    throw "Missing livery texture directory: $texturePath"
                }
                $modelName = 'Lovis' + $model.Body
                if ($model.Cockpit -eq 'Retrofit') { $modelName += 'Retrofit' }
                $panel = if ($model.Cockpit -eq 'Retrofit') { 'panel.retrofit' } else { 'panel' }
                $base = if ($Airframe -eq 'C47') { 'lovis-c47' } else { 'lovis-dc3' }
                $variation = Get-Value $section 'ui_variation'
                if (-not $variation) { $variation = $originalTitle }
                $variation = $variation.Replace('"', '').Replace("`r", ' ').Replace("`n", ' ')
                if ($variation -notmatch ('(?i)\b' + $model.Cockpit + '\b')) {
                    $variation += ' - ' + $model.Cockpit
                }
                $titleName = ($variation -replace '(?i)\s*(?:-\s*)?\b(classic|retrofit)\s*$','').Trim()
                if (-not $titleName -or $titleName -match '[\x00-\x1f]') {
                    throw "Invalid readable livery name: $originalTitle"
                }
                if ($titleName -match '(?i) - (Cargo|Troop|21-Seat|28-Seat|Sleeper) Configuration$') {
                    throw "Livery name uses a reserved loading configuration marker: $titleName"
                }
                if ($Airframe -eq 'C47' -and $Configuration -eq 'VIP') {
                    $base = 'lovis-c47'
                    $modelName = 'LovisPaxCargo'
                    if ($model.Cockpit -eq 'Retrofit') { $modelName += 'Retrofit' }
                    $variation = "$titleName - VIP - $($model.Cockpit)"
                    $title = "$uiType - $titleName - $($model.Cockpit)"
                } elseif ($Configuration -ne 'Standard') {
                    $base = 'lovis-' + $Airframe.ToLowerInvariant() + '-' + $Configuration.ToLowerInvariant()
                    $modelName = 'Lovis' + $model.Body
                    if ($model.Cockpit -eq 'Retrofit') { $modelName += 'Retrofit' }
                    $variation = "$titleName - $Configuration - $($model.Cockpit)"
                    $title = "$uiType - $titleName - $Configuration Configuration - $($model.Cockpit)"
                } else {
                    $title = "$uiType - $titleName - $($model.Cockpit)"
                }
                if ([Text.Encoding]::UTF8.GetByteCount($title) -gt 1024) {
                    throw "Livery title is too long: $title"
                }
                if ($titles.ContainsKey($title)) { throw "Duplicate livery title: $title" }
                $titles[$title] = $true
                $container = Join-Path $staging ('SimObjects\Airplanes\lovis-paint-' + (Get-Slug $title))
                if (Test-Path -LiteralPath $container) { throw "Duplicate livery container name: $title" }
                New-Item -ItemType Directory -Path $container | Out-Null
                if (-not $Install -and (Test-Path -LiteralPath $airplanes -PathType Container)) {
                    Link-Textures $texturePath $container $sourceRoot
                } else {
                    Copy-Textures $texturePath $container $sourceRoot
                    if (-not (Test-Path -LiteralPath $airplanes -PathType Container)) {
                        Write-Warning "Root-layout livery textures were copied because they have no standard aircraft VFS path: $sourceRoot"
                    }
                }
                Copy-LiveryThumbnails $texturePath (Join-Path $container 'texture.Lovis') @($cfg.DirectoryName, $sourceRoot)
                $lines = @('[VERSION]', 'major=1', 'minor=0', '', '[VARIATION]',
                    "base_container=`"..\$base`"", '', '[FLTSIM.0]',
                    "title=`"$title`"", "model=`"\..\..\lovis-dc3\model.$modelName`"",
                    "panel=`"\..\..\lovis-dc3\$panel`"", 'sound="\..\..\douglas-dc3\sound"',
                    'texture="Lovis"', 'ui_manufacturer="Douglas"', "ui_type=`"$uiType`"",
                    "ui_variation=`"$variation`"", 'ui_typerole="Twin Engine Prop"',
                    'ui_createdby="LoVis"', 'isUserSelectable=1', 'isFlyable=1')
                foreach ($key in @('atc_id','atc_id_enable','atc_airline','atc_flight_number','icao_airline')) {
                    $value = Get-Value $section $key
                    if ($value -and $value -notmatch '[\x00-\x1f"]') { $lines += "$key=`"$value`"" }
                }
                Write-Utf8 (Join-Path $container 'aircraft.cfg') (($lines -join "`r`n") + "`r`n")
                $names = Join-Path $staging 'html_ui\efb_ui\efb_apps\LovisDC3Logbook\Liveries'
                New-Item -ItemType Directory -Path $names -Force | Out-Null
                $namePath = Join-Path $names ($hash + '.json')
                if (Test-Path -LiteralPath $namePath) { throw "Duplicate livery identity metadata: $originalTitle" }
                Write-Utf8 $namePath ((@{
                    title = $title
                    displayName = $originalTitle
                } | ConvertTo-Json) + "`n")
                $count++
            }
        }
    }
    if ($count -eq 0) { throw 'No compatible Duckworks DC-3 livery variations were found.' }
    $manifest = [ordered]@{
        dependencies = @(); content_type = 'LIVERY'
        title = "LoVis $Airframe Liveries"
        manufacturer = 'Douglas'; creator = 'LoVis import'; package_version = '1.0.0'
        minimum_game_version = '1.0.0'; package_order_hint = 'CUSTOM_SIMOBJECTS'
        release_notes = @{ neutral = @{ LastUpdate = ''; OlderHistory = '' } }
        total_package_size = '00000000000000000000'
    }
    Write-Utf8 (Join-Path $staging 'manifest.json') (($manifest | ConvertTo-Json -Depth 6) + "`n")
    $entries = @(Get-ChildItem -LiteralPath $staging -Recurse -File | Where-Object { $_.Name -ne 'manifest.json' } |
        Sort-Object FullName | ForEach-Object {
            [ordered]@{ path = $_.FullName.Substring($staging.Length + 1).Replace('\','/')
                size = [long]$_.Length; date = $_.LastWriteTimeUtc.ToFileTimeUtc() }
        })
    Write-Utf8 (Join-Path $staging 'layout.json') ((@{content=$entries} | ConvertTo-Json -Depth 6) + "`n")
    $total = [long]0
    foreach ($entry in $entries) { $total += [long]$entry['size'] }
    $total += (Get-Item -LiteralPath (Join-Path $staging 'layout.json')).Length +
        (Get-Item -LiteralPath (Join-Path $staging 'manifest.json')).Length
    $manifest.total_package_size = $total.ToString('D20')
    Write-Utf8 (Join-Path $staging 'manifest.json') (($manifest | ConvertTo-Json -Depth 6) + "`n")
    $rollback = Join-Path $outputRoot ('.lovis-rollback-' + [Guid]::NewGuid().ToString('N'))
    $replacing = Test-Path -LiteralPath $destination
    if ($replacing) { Move-Item -LiteralPath $destination -Destination $rollback }
    try {
        Move-Item -LiteralPath $staging -Destination $destination
    } catch {
        if ($replacing) { Move-Item -LiteralPath $rollback -Destination $destination }
        throw
    }
    if ($replacing) { Remove-Item -LiteralPath $rollback -Recurse -Force }
    if ($Install) {
        if (-not (Test-Path -LiteralPath $BackupRoot -PathType Container)) {
            New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
        }
        if ($interactive) { Close-PackageExplorerWindows $explorerRoots $explorerExactPaths }
        & (Join-Path $PSScriptRoot 'Install-LovisLiveries.ps1') -BasePackagePath $BasePackagePath `
            -LiveryPackagePath $destination -BackupRoot $BackupRoot
        Write-Output "Import complete. Thumbnails included; backups saved in $BackupRoot. Original livery and existing maintenance records preserved."
        if ($interactive) {
            [void][System.Windows.Forms.MessageBox]::Show(
                "Import complete. Start MSFS and select the paint under LoVis.`n`nBackups: $BackupRoot",
                'LoVis livery import')
        }
    } else {
        Write-Output "Imported $count variation(s) to $destination. The original package and maintenance records were not changed."
    }
} catch {
    if ($Install -and $interactive) {
        [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'LoVis livery import failed')
    }
    throw
} finally {
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
    if ($Install -and (Test-Path -LiteralPath $destination)) {
        Remove-Item -LiteralPath $destination -Recurse -Force
    }
    if ($Install -and (Test-Path -LiteralPath $outputRoot) -and
        @(Get-ChildItem -LiteralPath $outputRoot -Force).Count -eq 0) {
        Remove-Item -LiteralPath $outputRoot
    }
}
