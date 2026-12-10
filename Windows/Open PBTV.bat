@echo off
rem Opens PBTV in a normal Microsoft Edge tab
for %%I in ("%~dp0..") do set "ROOT=%%~fI"
set "PBTV=%ROOT%\PBTV-source\app\index.html"
set "PBTV=%PBTV:\=/%"
start "" msedge "file:///%PBTV%"
