#!/usr/bin/env bash
set -euo pipefail

# Launch macOS Rust OS on Google Colab (zero VNC, Cloudflare Quick Tunnel)
# Usage:
#   MODE=prod bash launch_colab.sh   # Rust serves compiled dist/ directly (zero Node at runtime)
#   MODE=dev  bash launch_colab.sh   # Vite HMR (5173) proxying /api + /ws to Rust (8765) for live edits

MODE="${MODE:-prod}"
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
P_HTTP="http"
P_HTTPS="https"

echo "==> Building Rust backend (release)..."
cd "$ROOT_DIR/backend"
cargo build --release

if [ "$MODE" = "dev" ]; then
  echo "==> Starting Rust backend on 127.0.0.1:8765..."
  PORT=8765 STATIC_DIR="$ROOT_DIR/frontend/dist" nohup "$ROOT_DIR/backend/target/release/macos-rust-backend" >/tmp/rust_backend.log 2>&1 &
  echo "==> Starting Vite HMR dev server on 0.0.0.0:5173 (proxying /api and /ws to Rust)..."
  cd "$ROOT_DIR/frontend"
  [ -d node_modules ] || npm install --no-audit --no-fund
  nohup npm run dev -- --host 0.0.0.0 --port 5173 >/tmp/vite_dev.log 2>&1 &
  TUNNEL_PORT=5173
else
  echo "==> Starting Rust-only server on 127.0.0.1:8765 (serving static dist/, zero Node.js)..."
  PORT=8765 STATIC_DIR="$ROOT_DIR/frontend/dist" nohup "$ROOT_DIR/backend/target/release/macos-rust-backend" >/tmp/rust_backend.log 2>&1 &
  TUNNEL_PORT=8765
fi

sleep 2
echo "==> Verifying local Rust /api/sysinfo..."
curl -fsS 127.0.0.1:8765/api/sysinfo | head -c 260 && echo ""

CF_BIN="$(command -v cloudflared || echo /tmp/cloudflared)"
echo "==> Launching Cloudflare Quick Tunnel on port $TUNNEL_PORT using $CF_BIN..."
nohup "$CF_BIN" tunnel --url "${P_HTTP}://127.0.0.1:${TUNNEL_PORT}" --no-autoupdate >/tmp/cf_macos.log 2>&1 &
for i in $(seq 1 20); do
  URL=$(grep -oE "${P_HTTPS}://[a-z0-9-]+\.trycloudflare\.com" /tmp/cf_macos.log | head -n 1 || true)
  if [ -n "$URL" ]; then
    echo "LIVE_URL=$URL"
    exit 0
  fi
  sleep 1
done
echo "Tunnel log:" && cat /tmp/cf_macos.log
