# ParkSmart AI – one-time setup (Windows PowerShell)
# Creates the Python virtual environment OUTSIDE OneDrive (OneDrive file locks break pip installs inside synced folders),
# installs backend + frontend dependencies.
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Venv = Join-Path $HOME ".venvs\parksmart-ai"

if (-not (Test-Path "$Venv\Scripts\python.exe")) {
    Write-Host "Creating virtual environment at $Venv"
    python -m venv $Venv
}
& "$Venv\Scripts\python.exe" -m pip install --upgrade pip
& "$Venv\Scripts\python.exe" -m pip install -r "$Root\backend\requirements.txt"

Push-Location "$Root\frontend"
npm install
Pop-Location

Write-Host "`nSetup complete. Start the app with:  .\start-backend.ps1  and  .\start-frontend.ps1"
