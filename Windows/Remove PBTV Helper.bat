@echo off
title Remove PBTV Helper
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PBTV Helper.vbs" >nul 2>nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*pbtv-helper*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo The PBTV Helper is stopped and won't start with Windows any more.
pause
