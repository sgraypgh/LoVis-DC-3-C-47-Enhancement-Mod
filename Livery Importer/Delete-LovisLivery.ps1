param(
    [string]$BasePackagePath,
    [string]$BackupRoot,
    [string[]]$Titles,
    [switch]$Confirmed
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'Livery-Common.ps1')
$interactive = -not $PSBoundParameters.ContainsKey('Titles')
if ($interactive) { Add-Type -AssemblyName System.Windows.Forms }

function Assert-MsfsClosed {
    if (@(Get-Process -Name FlightSimulator2024,FlightSimulator -ErrorAction SilentlyContinue).Count) {
        throw 'Close MSFS before deleting liveries.'
    }
}

function Get-ImportedLiveries([string]$Base, $Files) {
    $metadata = @{}
    foreach ($relative in $Files.Keys | Where-Object {
        $_ -match '^html_ui\\efb_ui\\efb_apps\\LovisDC3Logbook\\Liveries\\[0-9a-f]{64}\.json$'
    }) {
        $data = Get-Content -LiteralPath $Files[$relative].Path -Raw | ConvertFrom-Json
        if (-not $data.title -or -not $data.displayName) { throw "Invalid livery metadata: $relative" }
        $title = [string]$data.title
        if ($metadata.ContainsKey($title)) { throw "Duplicate livery metadata title: $title" }
        $metadata[$title] = $relative
    }
    $found = @{}
    $airplanes = Join-Path $Base 'SimObjects\Airplanes'
    foreach ($folder in Get-ChildItem -LiteralPath $airplanes -Directory -Filter 'lovis-paint-*') {
        if ($folder.Name -like 'lovis-paint-default-*') { continue }
        $configRelative = "SimObjects\Airplanes\$($folder.Name)\aircraft.cfg"
        if (-not $Files.ContainsKey($configRelative)) { continue }
        $matches = [regex]::Matches([IO.File]::ReadAllText($Files[$configRelative].Path),
            '(?im)^\s*title\s*=\s*"([^"]+)"\s*(?:;.*)?$')
        if ($matches.Count -ne 1) { continue }
        $title = $matches[0].Groups[1].Value
        if (-not $metadata.ContainsKey($title)) { continue }
        if ($found.ContainsKey($title)) { throw "Duplicate imported aircraft title: $title" }
        $found[$title] = $true
        [pscustomobject]@{
            Title = $title
            Directory = "SimObjects\Airplanes\$($folder.Name)"
            Metadata = $metadata[$title]
        }
    }
}

try {
    Assert-MsfsClosed
    if (-not $BasePackagePath) { $BasePackagePath = Split-Path $PSScriptRoot -Parent }
    $BasePackagePath = (Resolve-Path -LiteralPath $BasePackagePath).ProviderPath.TrimEnd('\')
    $explorerRoots = @($BasePackagePath)
    $community = Split-Path $BasePackagePath -Parent
    $explorerExact = @()
    if ((Split-Path $community -Leaf) -ieq 'Community') { $explorerExact += $community }
    $baseItem = Get-Item -LiteralPath $BasePackagePath
    if ($baseItem.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        $targets = @($baseItem.Target)
        if ($targets.Count -ne 1 -or -not $targets[0]) { throw 'Cannot resolve the LoVis package shortcut.' }
        $BasePackagePath = (Resolve-Path -LiteralPath $targets[0]).ProviderPath.TrimEnd('\')
    }
    $explorerRoots += $BasePackagePath
    $base = $BasePackagePath
    if (-not (Test-Path -LiteralPath (Join-Path $base 'SimObjects\Airplanes\lovis-dc3\aircraft.cfg') -PathType Leaf)) {
        throw 'The selected package does not contain the LoVis DC-3.'
    }
    $manifest = Get-Content -LiteralPath (Join-Path $base 'manifest.json') -Raw | ConvertFrom-Json
    if ($manifest.content_type -ne 'AIRCRAFT' -and
        -not ($manifest.content_type -eq 'MISC' -and $manifest.package_order_hint -eq 'CUSTOM_SIMOBJECTS_PATCH')) {
        throw 'The selected package is not a supported LoVis aircraft package.'
    }
    $baseFiles = Read-PackageFiles $base
    $available = @(Get-ImportedLiveries $base $baseFiles | Sort-Object Title)
    if ($interactive) {
        if (-not $available.Count) {
            [void][System.Windows.Forms.MessageBox]::Show('No identifiable imported liveries were found.', 'LoVis livery deletion')
            return
        }
        $form = New-Object System.Windows.Forms.Form
        $form.Text = 'Delete imported LoVis liveries'
        $form.Width = 800; $form.Height = 470; $form.StartPosition = 'CenterScreen'
        $label = New-Object System.Windows.Forms.Label
        $label.Text = 'Check each imported aircraft entry to remove. Other entries and maintenance records are preserved.'
        $label.Left = 15; $label.Top = 15; $label.Width = 750
        $list = New-Object System.Windows.Forms.CheckedListBox
        $list.CheckOnClick = $true; $list.DisplayMember = 'Title'
        $list.Left = 15; $list.Top = 40; $list.Width = 750; $list.Height = 330
        foreach ($item in $available) { [void]$list.Items.Add($item) }
        $ok = New-Object System.Windows.Forms.Button
        $ok.Text = 'Delete'; $ok.Left = 590; $ok.Top = 380
        $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
        $cancel = New-Object System.Windows.Forms.Button
        $cancel.Text = 'Cancel'; $cancel.Left = 680; $cancel.Top = 380
        $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
        $form.Controls.AddRange(@($label,$list,$ok,$cancel))
        $form.AcceptButton = $ok; $form.CancelButton = $cancel
        try {
            if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return }
            $Titles = @($list.CheckedItems | ForEach-Object { $_.Title })
        } finally { $form.Dispose() }
        if (-not $Titles.Count) { throw 'No livery entries were selected.' }
        $message = "Delete these imported aircraft entries?`n`n" + ($Titles -join "`n") +
            "`n`nA package backup will be saved. Maintenance records are not deleted."
        if ([System.Windows.Forms.MessageBox]::Show($message, 'Confirm livery deletion',
            [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Warning,
            [System.Windows.Forms.MessageBoxDefaultButton]::Button2) -ne [System.Windows.Forms.DialogResult]::Yes) { return }
    } elseif (-not $Confirmed) {
        throw 'Noninteractive deletion requires -Confirmed.'
    }
    if (-not @($Titles).Count) { throw 'No livery entries were selected.' }
    $selected = @{}
    foreach ($title in $Titles) {
        if ($selected.ContainsKey($title)) { throw "Duplicate selection: $title" }
        $matches = @($available | Where-Object { $_.Title -eq $title })
        if ($matches.Count -ne 1) { throw "Not an identifiable imported livery: $title" }
        $selected[$title] = $matches[0]
    }
    if (-not $BackupRoot) {
        $documents = [Environment]::GetFolderPath([Environment+SpecialFolder]::MyDocuments)
        if (-not $documents) { throw 'Windows could not locate your Documents folder for backups.' }
        $BackupRoot = Join-Path $documents 'LoVis Livery Backups'
    }
    $backupPath = [IO.Path]::GetFullPath($BackupRoot).TrimEnd('\')
    if ($backupPath.Equals($base, [StringComparison]::OrdinalIgnoreCase) -or
        $backupPath.StartsWith($base + '\', [StringComparison]::OrdinalIgnoreCase) -or
        $base.StartsWith($backupPath + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The backup folder and package must not contain one another.'
    }
    if (-not (Test-Path -LiteralPath $BackupRoot -PathType Container)) {
        New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
    }
    $backupParent = (Resolve-Path -LiteralPath $BackupRoot).ProviderPath.TrimEnd('\')
    if ($backupParent.Equals($base, [StringComparison]::OrdinalIgnoreCase) -or
        $backupParent.StartsWith($base + '\', [StringComparison]::OrdinalIgnoreCase) -or
        $base.StartsWith($backupParent + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The backup folder and package must not contain one another.'
    }
    $remove = @{}
    foreach ($item in $selected.Values) {
        $remove[$item.Metadata] = $true
        foreach ($relative in $baseFiles.Keys) {
            if ($relative.StartsWith($item.Directory + '\', [StringComparison]::OrdinalIgnoreCase)) {
                $remove[$relative] = $true
            }
        }
    }
    $backup = Join-Path $backupParent ('lovis-delete-backup-' + [guid]::NewGuid().ToString('N'))
    $parent = Split-Path $base -Parent
    $stage = Join-Path $parent ('.lovis-delete-stage-' + [guid]::NewGuid().ToString('N'))
    $rollback = Join-Path $parent ('.lovis-delete-rollback-' + [guid]::NewGuid().ToString('N'))
    $failed = Join-Path $parent ('.lovis-delete-failed-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $backup,$stage | Out-Null
    try {
        Copy-Item -LiteralPath $base -Destination (Join-Path $backup 'base') -Recurse
        Verify-Files $baseFiles (Join-Path $backup 'base')
        foreach ($relative in $baseFiles.Keys) {
            if ($remove.ContainsKey($relative) -or $relative -in @('layout.json','manifest.json')) { continue }
            $destination = Join-Path $stage $relative
            New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
            Copy-Item -LiteralPath $baseFiles[$relative].Path -Destination $destination
            if ((Get-FileHash -LiteralPath $destination).Hash -cne $baseFiles[$relative].Hash) {
                throw "Staged file differs from original: $relative"
            }
        }
        $entries = @(Get-ChildItem -LiteralPath $stage -Recurse -File | Sort-Object FullName | ForEach-Object {
            [ordered]@{ path=$_.FullName.Substring($stage.Length + 1).Replace('\','/')
                size=[long]$_.Length; date=$_.LastWriteTimeUtc.ToFileTimeUtc() }
        })
        $encoding = New-Object Text.UTF8Encoding($false)
        [IO.File]::WriteAllText((Join-Path $stage 'layout.json'), ((@{content=$entries} | ConvertTo-Json -Depth 8) + "`n"), $encoding)
        $manifest | Add-Member -MemberType NoteProperty -Name total_package_size -Value '00000000000000000000' -Force
        [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), (($manifest | ConvertTo-Json -Depth 12) + "`n"), $encoding)
        $total = [long](Get-ChildItem -LiteralPath $stage -Recurse -File | Measure-Object Length -Sum).Sum
        $manifest.total_package_size = $total.ToString('D20')
        [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'), (($manifest | ConvertTo-Json -Depth 12) + "`n"), $encoding)
        $expected = Read-PackageFiles $stage
        if ($interactive) { Close-PackageExplorerWindows $explorerRoots $explorerExact }
        Assert-MsfsClosed
        Verify-Files $baseFiles $base
        [IO.Directory]::Move($base, $rollback)
        try {
            [IO.Directory]::Move($stage, $base)
            Verify-Files $expected $base
        } catch {
            $failure = $_
            if (Test-Path -LiteralPath $base) { [IO.Directory]::Move($base, $failed) }
            [IO.Directory]::Move($rollback, $base)
            Verify-Files $baseFiles $base
            throw $failure
        }
        try { Remove-Item -LiteralPath $rollback -Recurse -Force }
        catch { throw "Deletion completed, but cleanup failed for $rollback. Do not retry. Backup: $backup. Error: $($_.Exception.Message)" }
        Write-Output "Deleted $($selected.Count) imported aircraft entries. Backup: $backup. Maintenance records were preserved."
        if ($interactive) {
            [void][System.Windows.Forms.MessageBox]::Show("Deletion complete. Maintenance records were preserved.`n`nBackup: $backup", 'LoVis livery deletion')
        }
    } finally {
        if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    }
} catch {
    if ($interactive) { [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'LoVis livery deletion failed') }
    throw
}
