@echo off
title PeeXlorer
cd /d "%~dp0"
where node >nul 2>&1
if not errorlevel 1 goto run
echo.
echo  [!] Node.js not found on this machine.
echo      PeeXlorer real mode needs Node.js first.
echo.
pause
exit /b 1
:run
set "SID=%~2"
if "%SID%"=="" set "SID=L"
powershell -ExecutionPolicy Bypass -File "%~dp0PeeXlorer-launch.ps1" -Path "%~1" -Side "%SID%"
exit /b %errorlevel%
