@echo off
setlocal
set "ROOT=%~dp0"

cd /d "%ROOT%backend" || exit /b 1
if not exist "venv\Scripts\activate.bat" (
    echo Virtual environment not found. Run setup.bat first.
    exit /b 1
)
call "venv\Scripts\activate.bat" || exit /b 1

uvicorn app.main:app --reload --port 8000
