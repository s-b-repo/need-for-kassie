@echo off
rem Starts Need for Kassie on Windows: double-click this file. Options: run.bat --help
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 set "PATH=%PATH%;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs"
where node >nul 2>nul
if errorlevel 1 (
  echo Need for Kassie needs Node.js 24 or newer. Get it from https://nodejs.org/ and start again.
  pause
  exit /b 1
)
node launch.mjs %*
if errorlevel 1 (
  pause
  exit /b 1
)
