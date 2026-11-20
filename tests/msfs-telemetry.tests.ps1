$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot '..\tools\MsfsTelemetry.cs')
$buffer = [Runtime.InteropServices.Marshal]::AllocHGlobal(56)
try {
    [Runtime.InteropServices.Marshal]::WriteInt32($buffer, 36, 2)
    [Runtime.InteropServices.Marshal]::Copy([double[]]@(1234.5, 0.6798), 0, [IntPtr]::Add($buffer, 40), 2)
    $values = [Lovis.MsfsTelemetry]::DecodeNumericPacket($buffer, 56, 2)
    if ($values.Count -ne 2 -or $values[0] -ne 1234.5 -or $values[1] -ne 0.6798) {
        throw 'Numeric packet values/order were not preserved.'
    }
    'PASS: numeric packet values and order'

    foreach ($case in @(@(55, 2), @(56, 1))) {
        $rejected = $false
        try {
            $null = [Lovis.MsfsTelemetry]::DecodeNumericPacket($buffer, $case[0], $case[1])
        } catch {
            if ($_.Exception.InnerException -isnot [IO.InvalidDataException]) { throw }
            $rejected = $true
        }
        if (-not $rejected) { throw 'Malformed numeric payload was accepted.' }
    }
    'PASS: truncated payload and mismatched field count rejected'

    [Runtime.InteropServices.Marshal]::Copy([double[]]@([double]::NaN, 1), 0, [IntPtr]::Add($buffer, 40), 2)
    $rejected = $false
    try {
        $null = [Lovis.MsfsTelemetry]::DecodeNumericPacket($buffer, 56, 2)
    } catch {
        if ($_.Exception.InnerException -isnot [IO.InvalidDataException]) { throw }
        $rejected = $true
    }
    if (-not $rejected) { throw 'Non-finite reading was accepted.' }
    'PASS: non-finite readings rejected'
} finally {
    [Runtime.InteropServices.Marshal]::FreeHGlobal($buffer)
}
