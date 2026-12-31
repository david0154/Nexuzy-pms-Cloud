@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.6 or newer is required.
  echo Download and install it from https://nodejs.org
  pause
  exit /b 1
)
node scripts\start-easy.mjs
pause
