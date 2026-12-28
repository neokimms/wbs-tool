@echo off
rem WBS Portal server install (Windows) - double-click to install or update
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-server.ps1" %*
echo.
pause
