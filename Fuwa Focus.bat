@echo off
rem Opens Fuwa Focus. If it is not installed yet, builds the installer and runs it first.
setlocal
set "DIR=%LOCALAPPDATA%\Fuwa Focus"
if exist "%DIR%\fuwa-focus.exe" start "" "%DIR%\fuwa-focus.exe" & exit /b 0
if exist "%DIR%\Fuwa Focus.exe" start "" "%DIR%\Fuwa Focus.exe" & exit /b 0
call "%~dp0Install Fuwa Focus.bat"
