# macos-rust-os

A macOS-style Web Desktop powered by a **6.67 MB RAM** Rust backend (`axum` + `portable-pty` + `sysinfo`) with a real WebSocket PTY, live host filesystem access, and real-time system telemetry — no VNC required.

The React 19 + Vite 7 desktop UI is adapted from [`LikhithSP/MacOS-Web-Simulator`](https://github.com/LikhithSP/MacOS-Web-Simulator) with a debloated **10-icon Dock** wired directly to the host OS via the Rust server.

## Features

- **Real WebSocket PTY (`Terminal`)** — Full interactive shell session over WebSocket powered by `portable-pty`.
- **Host Filesystem Browser & Editor (`Linux Files`)** — Browse, inspect, and edit real files on the host machine.
- **Live Telemetry (`Settings`)** — Real-time CPU, memory, and system stats served from `/api/sysinfo` via `sysinfo`.
- **Debloated 10-icon Dock** — Clean React 19 + Vite 7 macOS desktop UI adapted from `LikhithSP/MacOS-Web-Simulator`.
- **Tiny Runtime Footprint** — Compiled Rust server (`axum`) runs in ~**6.67 MB RAM** and serves the built `frontend/dist/` directly with zero Node.js at runtime.
- **Zero-VNC Colab / Linux Launcher** — Built-in `launch_colab.sh` supporting Cloudflare Quick Tunnels in either `MODE=prod` (Rust-only) or `MODE=dev` (Vite HMR proxy).

## Structure

```text
backend/          Rust backend (axum + portable-pty + sysinfo)
frontend/         React 19 + Vite 7 macOS desktop UI
launch_colab.sh   Zero-VNC launcher for Google Colab / Linux
```

## Quick Start

### Production (Rust-only, zero Node.js at runtime)

```bash
MODE=prod bash launch_colab.sh
```

Or run manually:

```bash
cd backend && cargo build --release
PORT=8765 STATIC_DIR="../frontend/dist" ./target/release/macos-rust-backend
```

### Development (Vite HMR proxying `/api` and `/ws` to Rust)

```bash
MODE=dev bash launch_colab.sh
```

## License

MIT — see [LICENSE](LICENSE). UI adapted from [`LikhithSP/MacOS-Web-Simulator`](https://github.com/LikhithSP/MacOS-Web-Simulator) (MIT License, Copyright (c) 2026 Likhith SP).
