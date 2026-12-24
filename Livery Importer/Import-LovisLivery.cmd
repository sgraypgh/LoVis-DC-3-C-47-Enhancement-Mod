@echo off
cd /d "%TEMP%" || (
    echo Cannot access the Windows temporary folder. Import cancelled.
    pause
    exit /b 1
)
powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -File "%~dp0Import-LovisLivery.ps1" -Install
set "result=%errorlevel%"
pause
exit /b %result%
