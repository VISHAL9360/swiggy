@echo off
setlocal
set "ROOT=%~dp0"

cd /d "%ROOT%frontend" || exit /b 1
npm run dev
