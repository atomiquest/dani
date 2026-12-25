@echo off
rem Same film in the best quality: least compression, about 300 MB. Meant for editing or for making the final file.
title Tiny guitarist film, best quality
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Mode auto3master -Name strat-3d-master.mp4
pause
