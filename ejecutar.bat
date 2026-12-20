@echo off
cd /d "%~dp0"
echo Descargando precios de Coto... (tarda entre 5 y 15 minutos, no cierres esta ventana)
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\run.ps1"
echo.
if errorlevel 1 (
  echo Hubo un error. Revisa la carpeta logs.
) else (
  echo Listo. Abriendo la carpeta con el Excel...
  start "" "%~dp0output"
)
pause
