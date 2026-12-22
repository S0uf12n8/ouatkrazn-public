@echo off
rem ============================================================
rem  Water Association Management System - production launcher
rem  Works from ANY folder (all paths are relative to this file
rem  via %~dp0). No system-wide Python is used or required.
rem ============================================================

rem Always work from the folder this .bat lives in.
cd /d "%~dp0"

rem Do NOT inherit any system Python configuration.
set "PYTHONPATH="
set "PYTHONHOME="

rem Start the Flask server with the bundled, windowless Python.
rem pythonw.exe = the embedded Python with NO console window, so nothing
rem black ever flashes on screen. The server keeps running after this
rem script exits.
start "" "%~dp0python-embed\pythonw.exe" "%~dp0backend\app.py"

rem Give the server a moment to initialise the DB and start listening.
timeout /t 3 /nobreak >nul

rem Open the app in the user's default browser.
start "" "http://localhost:5000"
