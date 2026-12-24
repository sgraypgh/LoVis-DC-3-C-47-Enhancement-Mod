@echo off
cd /d "%TEMP%" || (
    echo Cannot access the Windows temporary folder. Deletion cancelled.
    pause
    exit /b 1
)
powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -File "%~dp0Delete-LovisLivery.ps1"
set "result=%errorlevel%"
pause
exit /b %result%
