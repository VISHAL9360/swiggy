#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "[1/2] Setting up Python virtual environment and backend dependencies..."
cd "$ROOT/backend"
if [ ! -d "venv" ]; then
  python3 -m venv venv
fi
# shellcheck disable=SC1091
source venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt

echo "[2/2] Installing frontend Node dependencies..."
cd "$ROOT/frontend"
npm install

echo "Setup complete! Next: copy backend/.env.example and frontend/.env.example to .env, fill Supabase values, and run ./seed.sh."
