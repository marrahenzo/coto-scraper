@echo off
cd /d "%~dp0"
echo Instalando... (puede tardar un minuto)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo ERROR: No se encontro Node.js. Instalalo desde https://nodejs.org y volve a intentar.
  pause
  exit /b 1
)
call npm install --no-fund --no-audit
if errorlevel 1 (
  echo.
  echo ERROR: La instalacion fallo. Revisa tu conexion a internet.
) else (
  echo.
  echo Instalacion completa. Ahora podes usar ejecutar.bat
)
pause
