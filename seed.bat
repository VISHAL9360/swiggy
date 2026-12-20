@echo off
setlocal
set "ROOT=%~dp0"

cd /d "%ROOT%backend" || exit /b 1
if not exist "venv\Scripts\activate.bat" (
    echo Virtual environment not found. Run setup.bat first.
    exit /b 1
)
call "venv\Scripts\activate.bat" || exit /b 1

echo Running Alembic migrations via DIRECT_URL...
alembic upgrade head || exit /b 1

echo Running idempotent seed script...
python -m app.seed || exit /b 1

echo Migrations and seed data completed.
