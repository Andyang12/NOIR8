@echo off
cd /d "%~dp0"
if not exist "NOIR8.html" (
  echo Missing NOIR8.html
  pause
  exit /b 1
)
start "" "%~dp0NOIR8.html"
