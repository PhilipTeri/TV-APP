@echo off
title Send PBTV to Fire Stick
rem Finds the newest PBTV app you downloaded from GitHub and shares it on your Wi-Fi for Downloader
set "APK="
for /f "delims=" %%f in ('dir /b /o-d "%USERPROFILE%\Downloads\PBTV*.apk" 2^>nul') do if not defined APK set "APK=%USERPROFILE%\Downloads\%%f"
if not defined APK (
  for /f "delims=" %%f in ('dir /b /o-d "%USERPROFILE%\Downloads\PBTV-android*.zip" 2^>nul') do if not defined APK (
    echo Unzipping %%f...
    powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\%%f' -DestinationPath '%TEMP%\pbtv-apk' -Force"
    if exist "%TEMP%\pbtv-apk\PBTV.apk" set "APK=%TEMP%\pbtv-apk\PBTV.apk"
  )
)
if not defined APK (
  echo.
  echo Couldn't find PBTV in your Downloads folder.
  echo Download "PBTV-android" from your GitHub repo's Actions page first, then run this again.
  echo.
  pause
  exit /b 1
)
echo Sending: %APK%
node "%~dp0send-to-firestick.js" "%APK%"
pause
