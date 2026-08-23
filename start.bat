@echo off
title AgriSetu — Starting...
color 0A

echo.
echo  ================================================
echo   AgriSetu — Smart LoRa Network Dashboard
echo   Teaching Sensors to Think Before They Speak
echo  ================================================
echo.

cd /d "%~dp0"

:: Install backend dependencies
echo [1/3] Installing backend dependencies...
pip install -r backend\requirements.txt --quiet
if errorlevel 1 (
    echo [ERROR] pip install failed. Make sure Python is installed.
    pause
    exit /b 1
)

echo [2/3] Starting AgriSetu backend on http://localhost:8000 ...
start "AgriSetu Backend" cmd /k "cd /d "%~dp0backend" && uvicorn main:app --reload --port 8000 --host 0.0.0.0"

:: Wait for backend to start
echo [3/3] Waiting for backend to start...
timeout /t 3 /nobreak >nul

:: Open landing page in browser
echo Opening landing page...
start "" "%~dp0index.html"

echo.
echo  ================================================
echo   Landing Page: file:///.../index.html
echo   API:       http://localhost:8000
echo   Docs:      http://localhost:8000/docs
echo  ================================================
echo.
echo  Press any key to stop the backend...
pause >nul

:: Kill the backend
taskkill /f /fi "WINDOWTITLE eq AgriSetu Backend" >nul 2>&1
echo Backend stopped.
