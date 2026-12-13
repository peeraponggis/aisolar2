@echo off
title PeeXlorer - Local Server - close this window to stop
cd /d "%~dp0"
where node >nul 2>&1
if not errorlevel 1 goto run
echo.
echo  [!] Node.js not found on this machine.
echo      PeeXlorer real mode needs Node.js first.
echo      Demo mode: open PeeXlorer.html directly.
echo.
pause
exit /b 1
:run
set "PEE_OPEN_PATH=%~1"
node "%~dp0PeeXlorer-server.js"
echo.
echo PeeXlorer server stopped.
pause
