@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "ADB_EXE="
if exist "C:\Users\ADMIN\platform-tools\adb.exe" set "ADB_EXE=C:\Users\ADMIN\platform-tools\adb.exe"
if not defined ADB_EXE if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB_EXE=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if not defined ADB_EXE if exist "C:\platform-tools\adb.exe" set "ADB_EXE=C:\platform-tools\adb.exe"
if not defined ADB_EXE (
  for /f "delims=" %%i in ('where adb 2^>nul') do set "ADB_EXE=%%i"
)

if not defined ADB_EXE (
  echo [ERROR] Could not find adb.exe. Please check your Android platform-tools installation.
  pause
  exit /b 1
)

echo Using ADB: "%ADB_EXE%"
"%ADB_EXE%" start-server >nul 2>&1
timeout /t 2 /nobreak >nul
echo.
"%ADB_EXE%" devices
echo.
echo If your device shows "unauthorized", tap "Allow USB debugging" on your phone screen, then press any key.
echo If it already shows "device", press any key to connect and start RupeeFlow...
pause >nul

"%ADB_EXE%" reverse tcp:8000 tcp:8000
if errorlevel 1 (
  echo [WARN] Could not set adb reverse yet. Make sure USB debugging is authorized on your phone.
) else (
  echo [OK] USB port forwarding active: Phone http://127.0.0.1:8000 -^> PC port 8000
  "%ADB_EXE%" shell am start -a android.intent.action.VIEW -d http://127.0.0.1:8000 >nul 2>&1
)

echo.
echo Starting RupeeFlow server on http://127.0.0.1:8000 ...
echo Keep this window open while using the app on your phone.
python server.py --port 8000
pause
