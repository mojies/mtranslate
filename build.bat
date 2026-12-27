@echo off
setlocal

set "BUILD_SCRIPT=%~dp0build.ps1"
if not exist "%BUILD_SCRIPT%" (
    echo Build script not found: %BUILD_SCRIPT%
    set "BUILD_EXIT=1"
    goto :done
)

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%BUILD_SCRIPT%" %*
set "BUILD_EXIT=%ERRORLEVEL%"

:done
echo.
if not "%BUILD_EXIT%"=="0" (
    echo Build failed with exit code %BUILD_EXIT%.
) else (
    echo You can now upload the package from the dist folder.
)

if not "%BUILD_NO_PAUSE%"=="1" pause
exit /b %BUILD_EXIT%
