@echo off
rem Renders the film on the fastest graphics card of this computer and saves strat-3d-reel.mp4 in this folder.
title Tiny guitarist film
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
pause
