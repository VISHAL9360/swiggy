#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"

if [ ! -f "venv/bin/activate" ]; then
  echo "Virtual environment not found. Run ./setup.sh first."
  exit 1
fi
# shellcheck disable=SC1091
source venv/bin/activate

echo "Running Alembic migrations via DIRECT_URL..."
alembic upgrade head

echo "Running idempotent seed script..."
python -m app.seed

echo "Migrations and seed data completed."
