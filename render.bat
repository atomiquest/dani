@echo off
rem Renders the film on the fastest graphics card of this computer and saves strat-3d-reel.mp4 in this folder.
cd /d "%~dp0"
start "Film page" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
timeout /t 2 >nul
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
rem A separate browser profile, so your normal windows stay open and the flag for the fast card takes effect.
start "" "%CHROME%" --user-data-dir="%TEMP%\tiny-guitarist-render" --no-first-run --force_high_performance_gpu --disable-background-timer-throttling --disable-renderer-backgrounding --app="http://localhost:8123/#auto2"
