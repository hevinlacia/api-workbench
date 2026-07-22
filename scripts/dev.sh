#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Starting API Workbench backend on http://127.0.0.1:8787"
(cd "$ROOT/backend" && cargo run) &
BACKEND_PID=$!

cleanup() {
  kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT

sleep 1

echo "Starting API Workbench frontend"
cd "$ROOT/frontend"
npm run dev
