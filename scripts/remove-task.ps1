# Removes the daily scheduled task.
$taskName = 'CotoScraper'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Host 'Listo. Se quito la ejecucion diaria.' -ForegroundColor Green
} else {
    Write-Host 'No habia ninguna ejecucion diaria programada.'
}
