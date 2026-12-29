@echo off
cd /d "%~dp0"
python -B -X utf8 scripts\publish.py %*
set "result=%errorlevel%"
pause
exit /b %result%
