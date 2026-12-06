@echo off
call "%~dp0..\fuwa-dev\tools\shared\make-release.bat" "%~dp0" %*
if errorlevel 1 exit /b %ERRORLEVEL%
if not defined TAURI_SIGNING_PRIVATE_KEY (
  echo   No TAURI_SIGNING_PRIVATE_KEY set, so this release has no in-app update file. See RELEASING.md.
  exit /b 0
)
echo.
echo   Signing the Windows installer for in-app updates...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\updater-release.ps1"
if errorlevel 1 (
  echo   The release was published, but latest.json was not. See RELEASING.md.
  pause
  exit /b 1
)
pushd "%~dp0"
for /f "delims=" %%v in ('node -p "require('./app/package.json').version"') do set "VER=%%v"
for /f "delims=" %%r in ('node -p "require('./fuwa-app.json').repo"') do set "REPO=%%r"
popd
echo   Uploading latest.json so the app can see this release...
gh release upload "v%VER%" --repo "%REPO%" --clobber "%~dp0release\%VER%\latest.json"
if errorlevel 1 (
  echo   latest.json was not uploaded. The installers are already on GitHub. See RELEASING.md.
  pause
  exit /b 1
)
echo   Uploaded latest.json.
pause
exit /b 0
