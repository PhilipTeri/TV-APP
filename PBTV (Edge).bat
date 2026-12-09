@echo off
rem Opens PBTV in Microsoft Edge, in its own app-style window (no tabs or address bar).
set "PBTV=%~dp0marquee-source\app\index.html"
set "PBTV=%PBTV:\=/%"
start "" msedge --app="file:///%PBTV%" --start-maximized
