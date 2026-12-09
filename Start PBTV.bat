@echo off
title PBTV
cd /d "%~dp0marquee-source"

rem --- 1. Node.js (one time) ---
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Installing Node.js - this only happens once. Click Yes if Windows asks for permission.
  echo.
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  set "PATH=%PATH%;%ProgramFiles%\nodejs"
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js could not be installed automatically.
  echo Please install the LTS version from https://nodejs.org and then double-click this file again.
  echo.
  pause
  exit /b 1
)

rem --- 2. PBTV's parts (one time, a couple of minutes) ---
if not exist "node_modules\electron" (
  echo.
  echo Setting up PBTV - this only happens once and takes a minute or two...
  echo.
  call npm install
)

rem --- 3. Start PBTV ---
echo.
echo Starting PBTV. Keep this window open while you use it.
call npm run dev
