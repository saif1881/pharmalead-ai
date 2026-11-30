@echo off
cd /d "%~dp0"
echo Starting PharmaLead AI...
echo Once the server starts, open http://localhost:8000 in your browser.
echo Keep this window open while using the website.
echo.
py -3 --version >nul 2>&1
if %errorlevel%==0 (
  py -3 server.py
) else (
  python server.py
)
echo.
echo The server has stopped. If Python was not found, install it from python.org.
pause
