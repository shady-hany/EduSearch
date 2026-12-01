@echo off
setlocal
cd /d "%~dp0"
title EduSearch GUI
if not exist "index.html" (
    echo ERROR: Place this file next to index.html in the EduSearch folder.
    pause
    exit /b 1
)
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
"%PY%" --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python is not available.
    pause
    exit /b 1
)
start "EduSearch Browser" /min cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:8000"
echo EduSearch: http://127.0.0.1:8000
echo Keep this window open. Press Ctrl+C to stop.
"%PY%" -m http.server 8000 --bind 127.0.0.1
pause
