@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js 20 or newer first.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo Missing build: dist\index.html
  echo This folder was copied without the dist folder, or the build is stale.
  echo Run: npm run build  (or pnpm build)
  pause
  exit /b 1
)
echo.
echo NOIR 8 online room server
echo   Local: http://localhost:4173
echo   LAN:   http://YOUR-LAN-IP:4173
echo   No npm install required for the online server.
echo.
node server.mjs
pause
