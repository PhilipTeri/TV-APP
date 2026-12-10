@echo off
title Collect a PBTV log from the Fire Stick
setlocal EnableDelayedExpansion
rem Saves what the Fire Stick recorded about PBTV (crashes, errors) to a text file on your Desktop.
rem Run it right after PBTV goes black or closes. Needs ADB debugging ON on the Fire Stick.

rem --- 2. get Google's small Android install tool (one time, about 10 MB) ---
set "TOOLS=%LOCALAPPDATA%\PBTV\platform-tools"
if not exist "%TOOLS%\adb.exe" (
  echo Downloading the Android install tool ^(one time^)...
  powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; New-Item -ItemType Directory -Force -Path '%LOCALAPPDATA%\PBTV' | Out-Null; Invoke-WebRequest 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile '%TEMP%\pt.zip'; Expand-Archive -LiteralPath '%TEMP%\pt.zip' -DestinationPath '%LOCALAPPDATA%\PBTV' -Force"
)
if not exist "%TOOLS%\adb.exe" ( echo The download didn't work. Check the internet connection and try again. & pause & exit /b 1 )
set "ADB=%TOOLS%\adb.exe"

rem --- 3. connect to the Fire Stick ---
echo.
echo On the Fire Stick: Settings ^> My Fire TV ^> About ^> Network shows its IP address.
set /p "IP=Type the Fire Stick's IP address (like 192.168.1.45) and press Enter: "
set "IP=%IP: =%"
"%ADB%" disconnect >nul 2>&1
echo.
echo Connecting... If the TV asks "Allow USB debugging?", tick "Always allow" and choose OK.
for /l %%n in (1,1,15) do (
  "%ADB%" connect %IP%:5555 >nul 2>&1
  "%ADB%" -s %IP%:5555 get-state 2>nul | find "device" >nul && goto :connected
  timeout /t 5 /nobreak >nul
)
echo.
rem a Fire Stick that's already approved (found automatically on the network)?
set "DEV="
for /f "tokens=1,2" %%a in ('"%ADB%" devices') do if "%%b"=="device" if not defined DEV set "DEV=%%a"
if defined DEV ( set "TARGET=!DEV!" & echo Found an approved Fire Stick: !DEV! & goto :collect )
echo What the Fire Stick reported:
"%ADB%" devices
echo.
echo Couldn't connect. Check that ADB debugging is ON on the Fire Stick, the IP address is right,
echo and that you chose OK on the TV. Then run this again.
pause & exit /b 1

:connected
set "TARGET=%IP%:5555"
:collect
set "OUT=%USERPROFILE%\Desktop\PBTV log.txt"
echo Collecting the log...
> "%OUT%" echo PBTV log collected %DATE% %TIME%
"%ADB%" -s !TARGET! shell dumpsys package com.pbtv.player | find "versionName" >> "%OUT%"
"%ADB%" -s !TARGET! logcat -d -v time -t 3000 *:W > "%TEMP%\pbtv-raw-log.txt"
rem take out your provider login (it's part of every stream address) before saving
powershell -NoProfile -Command "(Get-Content -Raw '%TEMP%\pbtv-raw-log.txt') -replace '/(live|movie|series)/[^/\s]+/[^/\s]+/', '/$1/USER/PASS/' -replace '(username|password)=[^&\s]+', '$1=HIDDEN' | Add-Content '%OUT%'"
del "%TEMP%\pbtv-raw-log.txt" >nul 2>&1
echo.
echo Saved to your Desktop as "PBTV log.txt". Send it to Claude.
pause
