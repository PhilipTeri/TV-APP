@echo off
rem Opens PBTV in Microsoft Edge in its own window
for %%I in ("%~dp0..") do set "ROOT=%%~fI"
set "PBTV=%ROOT%\PBTV app files\app\index.html"
set "PBTV=%PBTV:\=/%"
start "" msedge --app="file:///%PBTV%" --start-maximized
