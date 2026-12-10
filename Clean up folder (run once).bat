@echo off
title Tidying the IPTV APP folder
cd /d "%~dp0"
echo Tidying up the IPTV APP folder...

rem 1. stop the helper while things are tidied
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*pbtv-helper*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
timeout /t 1 /nobreak >nul

rem 2. remove the standalone (desktop) app: Electron and the downloaded build tools (about 300 MB)
if exist "PBTV-source\node_modules" rmdir /s /q "PBTV-source\node_modules"
if exist "PBTV-source\desktop" rmdir /s /q "PBTV-source\desktop"
if exist "PBTV-source\scripts\dev.mjs" del /q "PBTV-source\scripts\dev.mjs"

rem 3. old launchers go to the Recycle Bin (the new ones are in the Windows and Mac folders)
powershell -NoProfile -Command "Add-Type -AssemblyName Microsoft.VisualBasic; foreach ($f in 'Start PBTV.bat','Install VLC.bat','PBTV (Edge).bat','Install PBTV Helper.bat','Remove PBTV Helper.bat','Mac\PBTV for Mac.zip') { if (Test-Path -LiteralPath $f) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile((Resolve-Path -LiteralPath $f).Path, 'OnlyErrorDialogs', 'SendToRecycleBin') } }"

rem 4. point "start with Windows" at PBTV-source and start the helper again
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PBTV Helper.vbs"
set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if defined NODE if exist "PBTV-source\helper\node_modules" (
  > "%VBS%" echo CreateObject("WScript.Shell").Run """%NODE%"" ""%~dp0PBTV-source\helper\pbtv-helper.js""", 0, False
  wscript "%VBS%"
)

echo.
echo Done. Open PBTV with Windows\Open PBTV.bat from now on.
timeout /t 4 >nul
(goto) 2>nul & del "%~f0"
