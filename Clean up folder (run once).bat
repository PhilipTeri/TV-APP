@echo off
title Tidying the IPTV APP folder
cd /d "%~dp0"
echo Tidying up the IPTV APP folder...

rem 1. stop the helper while its folder is renamed
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*pbtv-helper*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
timeout /t 1 /nobreak >nul

rem 2. remove the standalone (desktop) app: Electron and the downloaded build tools (about 300 MB)
if exist "marquee-source\node_modules" rmdir /s /q "marquee-source\node_modules"
if exist "marquee-source\desktop" rmdir /s /q "marquee-source\desktop"
if exist "marquee-source\scripts\dev.mjs" del /q "marquee-source\scripts\dev.mjs"

rem 3. old launchers and copies go to the Recycle Bin (new ones are in the Windows and Mac folders)
powershell -NoProfile -Command "Add-Type -AssemblyName Microsoft.VisualBasic; foreach ($f in 'Start PBTV.bat','Install VLC.bat','PBTV (Edge).bat','Install PBTV Helper.bat','Remove PBTV Helper.bat','marquee-source.zip','PBTV for Mac.zip') { if (Test-Path -LiteralPath $f) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile((Resolve-Path -LiteralPath $f).Path, 'OnlyErrorDialogs', 'SendToRecycleBin') } }"

rem 4. give the app folder a clearer name
if exist "marquee-source" if not exist "PBTV app files" ren "marquee-source" "PBTV app files"

rem 5. point "start with Windows" at the new location and start the helper again
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PBTV Helper.vbs"
set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if defined NODE if exist "PBTV app files\helper\node_modules" (
  > "%VBS%" echo CreateObject("WScript.Shell").Run """%NODE%"" ""%~dp0PBTV app files\helper\pbtv-helper.js""", 0, False
  wscript "%VBS%"
)

echo.
echo Done. Use the Windows folder on this laptop and the Mac folder for a Mac.
timeout /t 4 >nul
(goto) 2>nul & del "%~f0"
