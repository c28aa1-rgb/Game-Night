@echo off
setlocal
set "SDK=C:\tizen-studio"
if defined TIZEN_STUDIO set "SDK=%TIZEN_STUDIO%"
set "SDB=%SDK%\tools\sdb.exe"
set "CLI=%SDK%\tools\ide\bin\tizen.bat"
if not exist "%SDB%" goto sdk
if not exist "%CLI%" goto sdk
if not exist "%~dp0GameNightTV\config.xml" goto extract
set "TV_IP="
set /p "TV_IP=TV IPv4 address shown in Network Status: "
rem Validate the environment entry before using it in a command line.
set TV_IP 2>nul | "%SystemRoot%\System32\findstr.exe" /r /x "TV_IP=[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*" >nul
if errorlevel 1 goto address
set "SERIAL=%TV_IP%:26101"
"%SDB%" connect "%SERIAL%"
"%SDB%" devices | "%SystemRoot%\System32\findstr.exe" /l /b /c:"%SERIAL%" >nul
if errorlevel 1 goto connect
set "OUT=%TEMP%\GameNight-%RANDOM%-%RANDOM%"
mkdir "%OUT%" || goto failed
call "%CLI%" package -t wgt -s GameNightTV -o "%OUT%" -- "%~dp0GameNightTV"
if errorlevel 1 goto signing
if not exist "%OUT%\*.wgt" goto signing
for %%F in ("%OUT%\*.wgt") do call "%CLI%" install -n "%%~nxF" -s "%SERIAL%" -- "%OUT%"
if errorlevel 1 goto failed
echo Open Game Night in Apps on the TV.
echo Signed package folder: "%OUT%"
pause
exit /b 0

:sdk
echo Install Tizen Studio with the CLI tools. If you used a custom folder,
echo set TIZEN_STUDIO to that folder or use the manual steps in Setup.txt.
goto error
:extract
echo Extract the entire ZIP before running this installer.
goto error
:address
echo Enter only the TV IPv4 address, for example 192.168.1.50.
goto error
:connect
echo TV unavailable. Check Developer Mode, PC address and Device Manager.
goto error
:signing
echo Signing failed. Check the GameNightTV Samsung certificate profile.
goto error
:failed
echo Check the TV DUID and Permit to install applications in Device Manager.
:error
pause
exit /b 1
