@echo off
rem Starts AnimaGen Studio and opens it in your browser. Close this window to stop it.
node "%~dp0bin\animagen.mjs" studio --open %*
if errorlevel 1 (
  echo.
  echo AnimaGen Studio stopped unexpectedly. Details are in %USERPROFILE%\.animagen\studio.log
  pause
)
