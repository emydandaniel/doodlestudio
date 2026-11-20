@echo off
title DoodleStudio Local Server
echo Starting DoodleStudio at http://localhost:8765 ...
start "" http://localhost:8765
python -m http.server 8765
pause
