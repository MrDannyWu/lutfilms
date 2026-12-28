@echo off
title LUTFILMS v2.4 Desktop Workstation
cd /d "%~dp0backend"

if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Initializing virtual environment and dependencies...
    python -m venv .venv --system-site-packages
    .venv\Scripts\python.exe -m pip install -r requirements.txt
)

start "" ".venv\Scripts\pythonw.exe" desktop_app.py %*

