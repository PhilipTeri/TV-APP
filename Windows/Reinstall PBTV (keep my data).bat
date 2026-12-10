@echo off
title Reinstall PBTV on Fire Stick (keep my data)
setlocal EnableDelayedExpansion
rem Removes PBTV and installs it again, KEEPING your login, My List and hidden titles.
rem Use it to make Fire TV redraw PBTV's home-screen tile.
rem Needs: Fire Stick > Settings > My Fire TV > Developer Options > ADB debugging = ON

rem --- 1. find the PBTV app you downloaded from GitHub ---
set "APK="
for /f "delims=" %%f in ('dir /b /o-d "%USERPROFILE%\Downloads\PBTV*.apk" 2^>nul') do if not defined APK set "APK=%USERPROFILE%\Downloads\%%f"
if not defined APK (
  for /f "delims=" %%f in ('dir /b /o-d "%USERPROFILE%\Downloads\PBTV-android*.zip" 2^>nul') do if not defined APK (
    powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\%%f' -DestinationPath '%TEMP%\pbtv-apk' -Force"
    if exist "%TEMP%\pbtv-apk\PBTV.apk" set "APK=%TEMP%\pbtv-apk\PBTV.apk"
  )
)
if not defined APK (
  echo Couldn't find PBTV in your Downloads folder. Download "PBTV-android" from GitHub's Actions page first.
  pause & exit /b 1
)

echo Using: %APK%
for %%A in ("%APK%") do echo Downloaded: %%~tA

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
if defined DEV ( set "TARGET=!DEV!" & echo Found an approved Fire Stick: !DEV! & goto :install )
echo What the Fire Stick reported:
"%ADB%" devices
echo.
echo Couldn't connect. Check that ADB debugging is ON on the Fire Stick, the IP address is right,
echo and that you chose OK on the TV. Then run this again.
pause & exit /b 1

:connected
set "TARGET=%IP%:5555"
:install
echo Connected. Removing PBTV (your data is kept)...
"%ADB%" -s !TARGET! shell pm uninstall -k com.pbtv.player
echo Installing PBTV again...
"%ADB%" -s !TARGET! install -r "%APK%"
if errorlevel 1 ( echo. & echo The install didn't finish - see the message above. & pause & exit /b 1 )
"%ADB%" -s !TARGET! shell monkey -p com.pbtv.player -c android.intent.category.LAUNCHER 1 >nul 2>&1
echo.
for /f "tokens=*" %%v in ('"%ADB%" -s !TARGET! shell dumpsys package com.pbtv.player ^| find "versionName"') do echo Installed version: %%v
echo Done! PBTV is installed and opening on the TV.
pause
