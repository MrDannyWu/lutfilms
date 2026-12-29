@echo off
setlocal
title LUTFILMS Desktop Workstation

:: Prefer compiled native LUTFILMS.exe (displays dedicated LUTFILMS icon & ProductName in Task Manager)
:: Pass --dev to force running directly from Python source via pythonw.exe
if /I not "%~1"=="--dev" (
    if exist "%~dp0dist\LUTFILMS\LUTFILMS.exe" (
        start "" "%~dp0dist\LUTFILMS\LUTFILMS.exe" %*
        exit /b 0
    )
)

if /I "%~1"=="--dev" shift

cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Initializing virtual environment and dependencies...
    python -m venv .venv --system-site-packages
    .venv\Scripts\python.exe -m pip install -r requirements.txt
)

start "" ".venv\Scripts\pythonw.exe" desktop_app.py %*
