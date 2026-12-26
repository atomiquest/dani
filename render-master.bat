@echo off
rem Higher bitrate for editing. Allow about 420 MB for this video.
title Tiny guitarist film, best quality
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Mode auto3master -Name strat-3d-master.mp4
pause
