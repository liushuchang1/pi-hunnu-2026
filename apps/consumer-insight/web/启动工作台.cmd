@echo off
setlocal
cd /d "%~dp0"
title ConsumerInsight
node server/http.ts --open
if errorlevel 1 pause
endlocal
