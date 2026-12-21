@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 with OpenSSL 3.5+ is required to play Need for Kassie.
  echo Download it from https://nodejs.org/ and run this launcher again.
  pause
  exit /b 1
)

if not exist "public\map\tiles.pack" (
  echo Map pack public\map\tiles.pack is missing.
  echo Run "sh tools/get-map.sh" or download tiles.pack from the GitHub Releases page.
  echo.
)

if /I "%~1"=="--no-open" (
  node play.mjs --no-open
  exit /b %errorlevel%
)
if /I "%~1"=="--browser" (
  node play.mjs
  exit /b %errorlevel%
)

if exist "desktop\node_modules\electron\dist\electron.exe" (
  start "" "desktop\node_modules\electron\dist\electron.exe" desktop %*
  exit /b 0
)

echo Opening Need for Kassie in a standalone window via Node.js...
node play.mjs --window
if errorlevel 1 pause
