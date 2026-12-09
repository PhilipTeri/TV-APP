@echo off
title Install VLC
echo.
echo Installing VLC media player. Click Yes if Windows asks for permission.
echo.
winget install -e --id VideoLAN.VLC --accept-package-agreements --accept-source-agreements
echo.
if exist "%ProgramFiles%\VideoLAN\VLC\vlc.exe" (
  echo VLC is installed. You can close this window and press "Open in VLC" in PBTV.
) else (
  echo VLC didn't install automatically. Get it free from https://www.videolan.org and run the installer.
)
echo.
pause
