@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe (
  call npm.cmd ci
  if errorlevel 1 goto fail
)
if not exist native\out\MusicView.exe (
  call npm.cmd run build
  if errorlevel 1 goto fail
)
if not exist dist\index.html (
  call npm.cmd run build
  if errorlevel 1 goto fail
)
start "" "node_modules\electron\dist\electron.exe" .
exit /b
:fail
pause
exit /b 1
