# Saves your Geoapify API key to backend/.env (git-ignored) without showing it on screen.
# Get a free key at https://myprojects.geoapify.com  ->  create a project  ->  copy the API key.
# Restart the backend afterwards (.\start-backend.ps1).
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot 'backend\.env'
$secure = Read-Host 'Paste your Geoapify API key' -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
if (-not $key) { Write-Host 'No key entered; nothing changed.'; exit 1 }

$lines = @()
if (Test-Path $envFile) { $lines = @(Get-Content $envFile | Where-Object { $_ -notmatch '^\s*PARKSMART_GEOAPIFY_API_KEY\s*=' }) }
$lines += "PARKSMART_GEOAPIFY_API_KEY=$key"
# UTF-8 without BOM: a BOM would corrupt the first variable name for the .env reader.
[IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object Text.UTF8Encoding $false))
Write-Host "Saved to backend\.env. Restart the backend to use it."
