#!/usr/bin/env bash
# Starts the whole office in one terminal: the database tunnel (if needed), the API and the office UI.
# Open http://localhost:5173 once it says ready. Ctrl+C stops everything this script started.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PIDS=()


stop() {
  echo; echo "Stopping…"
  for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap stop EXIT INT TERM

# 1. SSH tunnel to the company Postgres on the VM (skipped if the port is already open).
if ! nc -z 127.0.0.1 55433 2>/dev/null; then
  echo "Opening database tunnel…"
  ssh -N -o ExitOnForwardFailure=yes -L 55433:127.0.0.1:5432 -i ~/.ssh/id_rsa_mac jebdomingo@136.117.7.155 &
  PIDS+=($!)
  for _ in $(seq 1 20); do nc -z 127.0.0.1 55433 2>/dev/null && break; sleep 0.5; done
  nc -z 127.0.0.1 55433 || { echo "Tunnel did not open."; exit 1; }
fi

# 2. API on port 8000 (reads .env).
echo "Starting API on :8000…"
(cd "$ROOT/api" && exec uv run workforce serve --port 8000) &
PIDS+=($!)

# 3. Office UI on port 5173.
echo "Starting office on :5173…"
(cd "$ROOT/office" && exec npx vite --port 5173 --strictPort) &
PIDS+=($!)

for _ in $(seq 1 60); do curl -sf http://127.0.0.1:8000/api/health >/dev/null && break; sleep 1; done
echo "Ready: http://localhost:5173  (Ctrl+C to stop)"
# Keep running until Ctrl+C or until any part stops (macOS bash has no "wait -n").
while :; do
  for p in "${PIDS[@]}"; do kill -0 "$p" 2>/dev/null || { echo "A process stopped; shutting down."; exit 1; }; done
  sleep 2
done
