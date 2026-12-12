@echo off
setlocal
node "%~dp0scripts\review\build.mjs"
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "%~dp0.data\commit-review.html"
