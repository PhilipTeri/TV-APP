@echo off
title PBTV Helper setup
for %%I in ("%~dp0..") do set "ROOT=%%~fI"
cd /d "%ROOT%\PBTV app files\helper"

rem --- 1. Node.js (one time) ---
where node >nul 2>nul
if errorlevel 1 (
  echo Installing Node.js - this only happens once. Click Yes if Windows asks for permission.
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  set "PATH=%PATH%;%ProgramFiles%\nodejs"
)
set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if not defined NODE (
  echo Node.js could not be installed. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)

rem --- 2. FFmpeg (about 80 MB, one time) ---
echo.
echo Downloading the video converter (about 80 MB). This takes a minute...
call npm install --no-audit --no-fund
if not exist "node_modules\ffmpeg-static\ffmpeg.exe" (
  echo.
  echo The video converter didn't download. Check the internet connection and run this again.
  pause
  exit /b 1
)

rem --- 3. Start quietly with Windows (no window) ---
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PBTV Helper.vbs"
> "%VBS%" echo CreateObject("WScript.Shell").Run """%NODE%"" ""%ROOT%\PBTV app files\helper\pbtv-helper.js""", 0, False

rem --- 4. Start it now ---
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*pbtv-helper*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
wscript "%VBS%"
timeout /t 2 /nobreak >nul
echo.
echo All set. The PBTV Helper is running in the background and will start by itself with Windows.
echo You can close this window and play movies in PBTV.
echo.
pause
