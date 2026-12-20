@echo off
setlocal
set "ROOT=%~dp0"

echo [1/2] Setting up Python virtual environment and backend dependencies...
cd /d "%ROOT%backend" || exit /b 1
if not exist "venv\Scripts\python.exe" (
    python -m venv venv || exit /b 1
)
call "venv\Scripts\activate.bat" || exit /b 1
python -m pip install --upgrade pip || exit /b 1
pip install -r requirements.txt || exit /b 1

echo [2/2] Installing frontend Node dependencies...
cd /d "%ROOT%frontend" || exit /b 1
call npm install || exit /b 1

echo Setup complete! Next: copy backend\.env.example and frontend\.env.example to .env, fill Supabase values, and run seed.bat.
