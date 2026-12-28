@echo off
title LutFilms Optical Bench
cd /d "%~dp0backend"

if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Initializing virtual environment and dependencies...
    python -m venv .venv --system-site-packages
    .venv\Scripts\python.exe -m pip install -r requirements.txt
)

.venv\Scripts\python.exe run_server.py %*
pause
