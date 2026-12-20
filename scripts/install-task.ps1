# Registers a Windows scheduled task that runs the scraper every day.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1 [-Time 08:00]
param([string]$Time)

$taskName = 'CotoScraper'
$root = Split-Path -Parent $PSScriptRoot
$runScript = Join-Path $root 'scripts\run.ps1'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'No se encontro Node.js. Instalalo primero (ver README).' -ForegroundColor Red
    exit 1
}

if (-not $Time) {
    $Time = Read-Host 'A que hora queres que se ejecute todos los dias? (formato HH:MM, ej. 08:00) [08:00]'
    if (-not $Time) { $Time = '08:00' }
}
if ($Time -notmatch '^([01]\d|2[0-3]):[0-5]\d$') {
    Write-Host "Hora invalida: '$Time'. Usa el formato HH:MM, por ejemplo 08:00." -ForegroundColor Red
    exit 1
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runScript`"" `
    -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
# StartWhenAvailable: if the PC was off at that time, run as soon as it is turned on.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
    -Description 'Descarga diaria de precios de coto.com.ar a Excel' -Force | Out-Null

Write-Host ''
Write-Host "Listo. El scraper se va a ejecutar todos los dias a las $Time." -ForegroundColor Green
Write-Host "Los Excel quedan en: $(Join-Path $root 'output')"
