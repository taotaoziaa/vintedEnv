@echo off
setlocal
cd /d "%~dp0"

set "MOLTSKIN_PORT=8765"
set "MOLTSKIN_DATA_DIR=%~dp0data"
set "MOLTSKIN_CHROMIUM_BINARY=%~dp0data\kernels\159.0.8154.59\Browser\chrome.exe"

start "" "%~dp0.venv\Scripts\pythonw.exe" "%~dp0chromium\open_panel.py" --show-errors
