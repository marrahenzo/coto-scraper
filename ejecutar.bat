@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo ERROR: No se encontro Node.js. Ejecuta instalar.bat primero, o instala Node.js desde https://nodejs.org
  pause
  exit /b 1
)
if not exist "node_modules\" (
  echo.
  echo ERROR: Falta la carpeta node_modules. Ejecuta instalar.bat primero.
  pause
  exit /b 1
)
echo Iniciando Precios de Coto...
echo.
echo Mantene esta ventana abierta mientras uses la aplicacion.
echo Para cerrar la aplicacion, cerra esta ventana.
echo El navegador se abre solo cuando la aplicacion esta lista.
echo.
set COTO_OPEN=1
call npm start
if errorlevel 1 (
  echo.
  echo ERROR: La aplicacion se cerro con un error. Revisa el mensaje de arriba.
  pause
)
