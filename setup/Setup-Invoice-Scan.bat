@echo off
setlocal
title WORKMEC Invoice Scan - setup
set "DIR=%LOCALAPPDATA%\WORKMEC Invoice Scan"
set "SITE=https://prworkmec-cyber.github.io/invoice/setup"
set "NODE=https://nodejs.org/dist/v22.23.5/win-x64/node.exe"
set "WANT=247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a"
echo.
echo   WORKMEC INVOICE SCAN - SETUP
echo.
echo   This lets the Invoice Scan page use the scanner of this PC.
echo   It downloads Node.js (87 MB, from nodejs.org) and a small helper,
echo   and puts a SCAN INVOICE icon on your desktop.
echo   Nothing else on the PC is changed.
echo.
echo   To remove it later: delete the icon and this folder:
echo   "%DIR%"
echo.
echo   Press any key to start, or close this window to cancel.
pause >nul
where curl.exe >nul 2>nul || goto old
if not exist "%DIR%" mkdir "%DIR%"
echo.
echo   Step 1 of 3: getting the helper...
for %%f in (helper.js wia.js install.js icon.ico) do curl.exe -fsSL --retry 3 -o "%DIR%\%%f" "%SITE%/%%f" || goto net
echo   Step 2 of 3: getting Node.js, please wait...
call :check "%DIR%\node.exe"
if not errorlevel 1 goto ready
curl.exe -fL --retry 3 -# -o "%DIR%\node.download" "%NODE%" || goto net
call :check "%DIR%\node.download"
if errorlevel 1 goto bad
move /y "%DIR%\node.download" "%DIR%\node.exe" >nul || goto busy
:ready
echo   Step 3 of 3: making the desktop icon...
cscript.exe //Nologo //E:JScript "%DIR%\install.js" "%DIR%" || goto icon
echo.
echo   READY. From now on, just open SCAN INVOICE on your desktop.
echo   You can close this window.
pause >nul
exit /b 0

:check
if not exist "%~1" exit /b 1
set "GOT="
for /f "skip=1 delims=" %%h in ('certutil -hashfile "%~1" SHA256') do if not defined GOT set "GOT=%%h"
set "GOT=%GOT: =%"
if /i "%GOT%"=="%WANT%" exit /b 0
exit /b 1

:net
echo.
echo   The download did not work. Check the internet and open this file again.
goto end
:bad
del "%DIR%\node.download" >nul 2>nul
echo.
echo   The downloaded file was not correct, so it was deleted. Open this file again.
goto end
:busy
echo.
echo   Please close the scanner helper window, then open this file again.
goto end
:icon
echo.
echo   The desktop icon could not be made. Please send a photo of this window to the person who sent you this app.
goto end
:old
echo.
echo   This Windows is too old for the setup. It needs Windows 10 or 11.
:end
pause >nul
exit /b 1
