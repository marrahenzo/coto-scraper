@echo off
cd /d "%~dp0"
echo Instalando... (puede tardar un minuto)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo ERROR: No se encontro Node.js. Instalalo desde https://nodejs.org ^(version 22 o mas nueva^) y volve a intentar.
  pause
  exit /b 1
)
for /f "tokens=1 delims=v." %%V in ('node -v') do set NODE_MAJOR=%%V
if not defined NODE_MAJOR set NODE_MAJOR=0
if %NODE_MAJOR% LSS 22 (
  echo.
  echo ERROR: Tenes Node.js version %NODE_MAJOR%, y este programa necesita la version 22 o mas nueva.
  echo Instala la ultima version LTS desde https://nodejs.org, reinicia la PC y volve a intentar.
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
