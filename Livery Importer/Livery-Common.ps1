function Read-PackageFiles([string]$Package) {
    $files = @{}
    $listed = @{}
    $layout = Get-Content -LiteralPath (Join-Path $Package 'layout.json') -Raw | ConvertFrom-Json
    foreach ($entry in $layout.content) {
        $relative = $entry.path.Replace('/', '\')
        if (-not $relative -or [IO.Path]::IsPathRooted($relative) -or
            $relative -match '(^|\\)\.\.(\\|$)' -or $listed.ContainsKey($relative) -or
            $relative -in @('manifest.json','layout.json')) {
            throw "Invalid or duplicate layout path: $Package - $relative"
        }
        $file = Get-Item -LiteralPath (Join-Path $Package $relative)
        if ($file.PSIsContainer -or $file.Length -ne [long]$entry.size) {
            throw "Invalid layout file: $($file.FullName)"
        }
        $listed[$relative] = $true
    }
    if ((Get-Item -LiteralPath $Package).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Use the real package directory, not its Community junction: $Package"
    }
    foreach ($item in Get-ChildItem -LiteralPath $Package -Recurse -Force) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Linked package assets are not supported: $($item.FullName)"
        }
        if ($item.PSIsContainer) { continue }
        $relative = $item.FullName.Substring($Package.Length + 1)
        if ($relative -notin @('manifest.json','layout.json') -and -not $listed.ContainsKey($relative)) {
            throw "File missing from layout: $($item.FullName)"
        }
        $files[$relative] = [pscustomobject]@{Path=$item.FullName; Hash=(Get-FileHash -LiteralPath $item.FullName).Hash}
    }
    return $files
}

function Verify-Files($Files, [string]$Directory) {
    $actual = @(Get-ChildItem -LiteralPath $Directory -Recurse -File -Force)
    if ($actual.Count -ne $Files.Count) { throw "File count mismatch: $Directory" }
    foreach ($relative in $Files.Keys) {
        $path = Join-Path $Directory $relative
        if (-not (Test-Path -LiteralPath $path -PathType Leaf) -or
            (Get-FileHash -LiteralPath $path).Hash -cne $Files[$relative].Hash) {
            throw "File hash mismatch: $path"
        }
    }
}

function Test-ExplorerDisconnected([Exception]$Exception) {
    while ($null -ne $Exception) {
        if ($Exception -is [Runtime.InteropServices.COMException] -and $Exception.HResult -eq -2147417848) {
            return $true
        }
        $Exception = $Exception.InnerException
    }
    return $false
}

function Get-PackageExplorerWindows($Windows, [string[]]$Roots, [string[]]$ExactPaths = @()) {
    foreach ($window in $Windows) {
        try {
            $executable = [string]$window.FullName
            $location = [string]$window.LocationURL
        } catch {
            if (Test-ExplorerDisconnected $_.Exception) { continue }
            throw
        }
        if ([IO.Path]::GetFileName($executable) -ine 'explorer.exe') { continue }
        $uri = $null
        if (-not [Uri]::TryCreate($location, [UriKind]::Absolute, [ref]$uri) -or
            -not $uri.IsFile) { continue }
        $path = $uri.LocalPath.TrimEnd('\')
        $matched = $false
        foreach ($exact in $ExactPaths) {
            if ($path.Equals($exact.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)) {
                $matched = $true
                break
            }
        }
        foreach ($root in $Roots) {
            $root = $root.TrimEnd('\')
            if ($path.Equals($root, [StringComparison]::OrdinalIgnoreCase) -or
                $path.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) {
                $matched = $true
                break
            }
        }
        if ($matched) { $window }
    }
}

function Invoke-PackageExplorerClose($Windows, [string[]]$Roots, [string[]]$ExactPaths) {
    foreach ($window in $Windows) {
        if (-not @(Get-PackageExplorerWindows @($window) $Roots $ExactPaths).Count) { continue }
        try { $window.Quit() }
        catch {
            if (-not (Test-ExplorerDisconnected $_.Exception)) { throw }
        }
    }
}

function Close-PackageExplorerWindows([string[]]$Roots, [string[]]$ExactPaths) {
    $shell = New-Object -ComObject Shell.Application
    $windows = @(Get-PackageExplorerWindows @($shell.Windows()) $Roots $ExactPaths)
    if (-not $windows.Count) { return }
    $answer = [System.Windows.Forms.MessageBox]::Show(
        "Windows has File Explorer open in the LoVis package or its Community folder. Close the matching Explorer windows before continuing? Other tabs in those windows may also close.`n`nChoose No to cancel.",
        'LoVis livery tools', [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question,
        [System.Windows.Forms.MessageBoxDefaultButton]::Button2)
    if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) {
        throw 'Operation cancelled; Explorer windows were not closed.'
    }
    Invoke-PackageExplorerClose $windows $Roots $ExactPaths
    Start-Sleep -Milliseconds 500
    $shell = New-Object -ComObject Shell.Application
    if (@(Get-PackageExplorerWindows @($shell.Windows()) $Roots $ExactPaths).Count) {
        throw 'A matching Explorer window is still open. Close it before continuing.'
    }
}
