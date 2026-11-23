@echo off
rem Builds the Android release APK and signs it with the release key in the signing folder.
rem The result is apk\fuwa-focus-latest.apk. Progress is written to apk\build-log.txt.
setlocal
set "HERE=%~dp0"
set "OUT=%HERE%apk"
set "LOG=%OUT%\build-log.txt"
echo RUNNING> "%OUT%\build-status.txt"
cd /d "%HERE%app"
if not defined JAVA_HOME set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
if not defined ANDROID_HOME set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not defined NDK_HOME for /d %%d in ("%ANDROID_HOME%\ndk\*") do set "NDK_HOME=%%d"
echo JAVA_HOME=%JAVA_HOME% > "%LOG%"
echo ANDROID_HOME=%ANDROID_HOME% >> "%LOG%"
echo NDK_HOME=%NDK_HOME% >> "%LOG%"
rem Bring the packages in line with package.json first (new plugins get installed here).
call npm install --no-audit --no-fund >> "%LOG%" 2>&1
if errorlevel 1 goto fail
rem Only 64-bit ARM phones (nearly every phone from the last ten years): a quarter of the compiling of all four kinds,
rem and a much smaller APK. "set FUWA_ALL_ABIS=1" first to build for old 32-bit phones and emulators too.
set "ABI=--target aarch64"
if defined FUWA_ALL_ABIS set "ABI="
call npm run tauri android build -- --apk %ABI% >> "%LOG%" 2>&1
if errorlevel 1 goto fail
set "APK=%HERE%app\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
if not exist "%APK%" goto fail
for /d %%d in ("%ANDROID_HOME%\build-tools\*") do set "BT=%%d"
rem Sign with the release key in the signing folder (never committed). Without it, fall back to the test key.
set "KS=%HERE%signing\fuwa-focus-release.keystore"
if exist "%KS%" (
  call "%BT%\apksigner.bat" sign --ks "%KS%" --ks-key-alias fuwa --ks-pass "file:%HERE%signing\keystore-password.txt" --out "%OUT%\fuwa-focus-latest.apk" "%APK%" >> "%LOG%" 2>&1
) else (
  echo No release key found, signing with the test key. >> "%LOG%"
  call "%BT%\apksigner.bat" sign --ks "%OUT%\debug.keystore" --ks-pass pass:android --out "%OUT%\fuwa-focus-latest.apk" "%APK%" >> "%LOG%" 2>&1
)
if errorlevel 1 goto fail
rem Note which version the APK is, so the desktop app of that same version can hand it to a paired phone ("Update from the PC").
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do echo %%v> "%OUT%\fuwa-focus-latest.version"
echo DONE> "%OUT%\build-status.txt"
exit /b 0
:fail
echo FAILED> "%OUT%\build-status.txt"
exit /b 1
