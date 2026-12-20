# Runs the scraper and appends output to logs\scrape_YYYY-MM-DD.log.
# Used by the scheduled task (and by ejecutar.bat).
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force -Path (Join-Path $root 'logs') | Out-Null
$log = Join-Path $root ("logs\scrape_{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
& node (Join-Path $root 'src\index.js') 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $log -Append
exit $LASTEXITCODE
