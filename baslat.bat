@echo off
title Kim YZ & Veri Bilimi Uzmani - Yerel Sunucu
cd /d "%~dp0"
echo Yerel oyun ve admin sunucusu baslatiliyor...
echo Oyun:        http://127.0.0.1:8765/
echo Admin Panel: http://127.0.0.1:8765/admin.html
start "" "http://127.0.0.1:8765/"
python server.py --port 8765
pause
