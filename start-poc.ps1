$ErrorActionPreference = "Stop"
Write-Host "Starting UPU POC..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\server'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\web'; npm run dev"
Write-Host "Server: http://localhost:8787" -ForegroundColor Green
Write-Host "Web:    http://localhost:5173" -ForegroundColor Green
