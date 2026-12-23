# Starts the FastAPI backend on http://127.0.0.1:8000 (API docs at /docs).
# First start in demo mode seeds the database and trains the model automatically (~30 s).
$Venv = Join-Path $HOME ".venvs\parksmart-ai"
Set-Location (Join-Path $PSScriptRoot "backend")
& "$Venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
