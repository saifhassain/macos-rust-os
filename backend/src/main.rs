use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::UNIX_EPOCH,
};
use sysinfo::{Disks, Pid, System};
use tokio::sync::mpsc;
use tower_http::{
    cors::CorsLayer,
    services::{ServeDir, ServeFile},
};

struct AppState {
    sys: Mutex<System>,
    default_cwd: PathBuf,
}

#[derive(Serialize)]
struct ProcInfo {
    pid: u32,
    name: String,
    rss_mb: f64,
    cpu_pct: f32,
}

#[derive(Serialize)]
struct SysInfoResponse {
    backend: &'static str,
    hostname: String,
    os_name: String,
    kernel: String,
    arch: &'static str,
    cpu_brand: String,
    cpu_count: usize,
    cpu_pct: f32,
    ram_used_mb: f64,
    ram_total_mb: f64,
    ram_pct: f64,
    disk_used_gb: f64,
    disk_total_gb: f64,
    disk_pct: f64,
    uptime_secs: u64,
    uptime_human: String,
    server_rss_mb: f64,
    default_cwd: String,
    procs: Vec<ProcInfo>,
}

#[derive(Deserialize)]
struct PathQuery {
    path: Option<String>,
}

#[derive(Serialize)]
struct FsEntry {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
    mtime: u64,
}

#[derive(Serialize)]
struct FsListResponse {
    path: String,
    parent: String,
    entries: Vec<FsEntry>,
}

#[derive(Deserialize)]
struct WriteReq {
    path: String,
    content: String,
}

#[derive(Deserialize)]
struct PathReq {
    path: String,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum PtyClientMsg {
    Input { data: String },
    Resize { cols: u16, rows: u16 },
}

fn format_uptime(secs: u64) -> String {
    let h = secs / 3600;
    let m = (secs % 3600) / 60;
    let s = secs % 60;
    format!("{h}h {m}m {s}s")
}

fn detect_default_cwd() -> PathBuf {
    if let Ok(env_cwd) = std::env::var("MACOS_RUST_CWD") {
        let p = PathBuf::from(env_cwd);
        if p.exists() {
            return p;
        }
    }
    for candidate in ["/content", "/kaggle/working"] {
        let p = PathBuf::from(candidate);
        if p.exists() {
            return p;
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

async fn api_sysinfo(State(state): State<Arc<AppState>>) -> Json<SysInfoResponse> {
    let mut sys = state.sys.lock().unwrap();
    sys.refresh_cpu_all();
    sys.refresh_memory();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let cpu_count = sys.cpus().len().max(1);
    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Generic x86_64 CPU".to_string());
    let cpu_pct = sys.global_cpu_usage();

    let ram_total_mb = sys.total_memory() as f64 / (1024.0 * 1024.0);
    let ram_used_mb = sys.used_memory() as f64 / (1024.0 * 1024.0);
    let ram_pct = if ram_total_mb > 0.0 {
        (ram_used_mb / ram_total_mb) * 100.0
    } else {
        0.0
    };

    let disks = Disks::new_with_refreshed_list();
    let (disk_used_gb, disk_total_gb) = disks
        .list()
        .iter()
        .find(|d| d.mount_point() == Path::new("/") || d.mount_point() == Path::new("C:\\"))
        .or_else(|| disks.list().first())
        .map(|d| {
            let total = d.total_space() as f64 / 1e9;
            let avail = d.available_space() as f64 / 1e9;
            ((total - avail).max(0.0), total)
        })
        .unwrap_or((0.0, 0.0));
    let disk_pct = if disk_total_gb > 0.0 {
        (disk_used_gb / disk_total_gb) * 100.0
    } else {
        0.0
    };

    let my_pid = Pid::from_u32(std::process::id());
    let server_rss_mb = sys
        .process(my_pid)
        .map(|p| p.memory() as f64 / (1024.0 * 1024.0))
        .unwrap_or(0.0);

    let mut procs: Vec<ProcInfo> = sys
        .processes()
        .values()
        .map(|p| ProcInfo {
            pid: p.pid().as_u32(),
            name: p.name().to_string_lossy().to_string(),
            rss_mb: (p.memory() as f64 / (1024.0 * 1024.0) * 10.0).round() / 10.0,
            cpu_pct: (p.cpu_usage() * 10.0).round() / 10.0,
        })
        .collect();
    procs.sort_by(|a, b| {
        b.rss_mb
            .partial_cmp(&a.rss_mb)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    procs.truncate(10);

    let uptime_secs = System::uptime();

    Json(SysInfoResponse {
        backend: "Rust (axum + portable-pty + sysinfo)",
        hostname: System::host_name().unwrap_or_else(|| "macos-rust-host".into()),
        os_name: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.into()),
        kernel: System::kernel_version().unwrap_or_else(|| "unknown".into()),
        arch: std::env::consts::ARCH,
        cpu_brand,
        cpu_count,
        cpu_pct: (cpu_pct * 10.0).round() / 10.0,
        ram_used_mb: (ram_used_mb * 10.0).round() / 10.0,
        ram_total_mb: (ram_total_mb * 10.0).round() / 10.0,
        ram_pct: (ram_pct * 10.0).round() / 10.0,
        disk_used_gb: (disk_used_gb * 10.0).round() / 10.0,
        disk_total_gb: (disk_total_gb * 10.0).round() / 10.0,
        disk_pct: (disk_pct * 10.0).round() / 10.0,
        uptime_secs,
        uptime_human: format_uptime(uptime_secs),
        server_rss_mb: (server_rss_mb * 100.0).round() / 100.0,
        default_cwd: state.default_cwd.to_string_lossy().to_string(),
        procs,
    })
}

async fn api_fs_list(
    State(state): State<Arc<AppState>>,
    Query(q): Query<PathQuery>,
) -> impl IntoResponse {
    let target = q
        .path
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| state.default_cwd.clone());

    let read_dir = match std::fs::read_dir(&target) {
        Ok(rd) => rd,
        Err(e) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({ "error": e.to_string() })),
            )
                .into_response();
        }
    };

    let mut entries = Vec::new();
    for entry in read_dir.flatten() {
        let p = entry.path();
        let meta = entry.metadata().ok();
        let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let mtime = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        entries.push(FsEntry {
            name: entry.file_name().to_string_lossy().to_string(),
            path: p.to_string_lossy().to_string(),
            is_dir,
            size,
            mtime,
        });
    }
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let parent = target
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| target.to_string_lossy().to_string());

    Json(FsListResponse {
        path: target.to_string_lossy().to_string(),
        parent,
        entries,
    })
    .into_response()
}

async fn api_fs_read(Query(q): Query<PathQuery>) -> impl IntoResponse {
    let Some(path) = q.path else {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "missing path" })),
        )
            .into_response();
    };
    match std::fs::read(&path) {
        Ok(bytes) => {
            let slice = if bytes.len() > 1_048_576 {
                &bytes[..1_048_576]
            } else {
                &bytes[..]
            };
            let content = String::from_utf8_lossy(slice).to_string();
            Json(serde_json::json!({ "path": path, "size": bytes.len(), "content": content }))
                .into_response()
        }
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn api_fs_write(Json(req): Json<WriteReq>) -> impl IntoResponse {
    match std::fs::write(&req.path, req.content.as_bytes()) {
        Ok(()) => Json(serde_json::json!({ "ok": true, "path": req.path, "size": req.content.len() }))
            .into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn api_fs_mkdir(Json(req): Json<PathReq>) -> impl IntoResponse {
    match std::fs::create_dir_all(&req.path) {
        Ok(()) => Json(serde_json::json!({ "ok": true, "path": req.path })).into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn api_fs_delete(Json(req): Json<PathReq>) -> impl IntoResponse {
    let p = Path::new(&req.path);
    let res = if p.is_dir() {
        std::fs::remove_dir_all(p)
    } else {
        std::fs::remove_file(p)
    };
    match res {
        Ok(()) => Json(serde_json::json!({ "ok": true })).into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn ws_pty(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_pty(socket, state))
}

async fn handle_pty(socket: WebSocket, state: Arc<AppState>) {
    let pty_system = native_pty_system();
    let pair = match pty_system.openpty(PtySize {
        rows: 28,
        cols: 100,
        pixel_width: 0,
        pixel_height: 0,
    }) {
        Ok(p) => p,
        Err(_) => return,
    };

    let mut cmd = if cfg!(windows) {
        CommandBuilder::new("powershell.exe")
    } else {
        let mut c = CommandBuilder::new("/bin/bash");
        c.env("TERM", "xterm-256color");
        c
    };
    cmd.cwd(&state.default_cwd);

    let mut child = match pair.slave.spawn_command(cmd) {
        Ok(c) => c,
        Err(_) => return,
    };
    drop(pair.slave);

    let mut reader = match pair.master.try_clone_reader() {
        Ok(r) => r,
        Err(_) => return,
    };
    let writer = match pair.master.take_writer() {
        Ok(w) => Arc::new(Mutex::new(w)),
        Err(_) => return,
    };
    let master = Arc::new(Mutex::new(pair.master));

    let (tx, mut rx) = mpsc::channel::<String>(64);

    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let s = String::from_utf8_lossy(&buf[..n]).to_string();
                    if tx.blocking_send(s).is_err() {
                        break;
                    }
                }
            }
        }
    });

    let (mut ws_sender, mut ws_receiver) = socket.split();

    let send_task = tokio::spawn(async move {
        while let Some(chunk) = rx.recv().await {
            if ws_sender.send(Message::Text(chunk.into())).await.is_err() {
                break;
            }
        }
    });

    let writer_clone = writer.clone();
    let master_clone = master.clone();
    while let Some(Ok(msg)) = ws_receiver.next().await {
        if let Message::Text(txt) = msg {
            if let Ok(parsed) = serde_json::from_str::<PtyClientMsg>(&txt) {
                match parsed {
                    PtyClientMsg::Input { data } => {
                        if let Ok(mut w) = writer_clone.lock() {
                            let _ = w.write_all(data.as_bytes());
                            let _ = w.flush();
                        }
                    }
                    PtyClientMsg::Resize { cols, rows } => {
                        if let Ok(m) = master_clone.lock() {
                            let _ = m.resize(PtySize {
                                rows: rows.max(5),
                                cols: cols.max(20),
                                pixel_width: 0,
                                pixel_height: 0,
                            });
                        }
                    }
                }
            } else if let Ok(mut w) = writer_clone.lock() {
                let _ = w.write_all(txt.as_bytes());
                let _ = w.flush();
            }
        } else if let Message::Close(_) = msg {
            break;
        }
    }

    send_task.abort();
    let _ = child.kill();
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8765);
    let static_dir = std::env::var("STATIC_DIR").unwrap_or_else(|_| "../frontend/dist".into());
    let index_file = format!("{static_dir}/index.html");

    let mut sys = System::new_all();
    sys.refresh_all();

    let state = Arc::new(AppState {
        sys: Mutex::new(sys),
        default_cwd: detect_default_cwd(),
    });

    let serve_dir = ServeDir::new(&static_dir).fallback(ServeFile::new(&index_file));

    let app = Router::new()
        .route("/api/sysinfo", get(api_sysinfo))
        .route("/api/fs/list", get(api_fs_list))
        .route("/api/fs/read", get(api_fs_read))
        .route("/api/fs/write", post(api_fs_write))
        .route("/api/fs/mkdir", post(api_fs_mkdir))
        .route("/api/fs/delete", post(api_fs_delete))
        .route("/ws/pty", get(ws_pty))
        .fallback_service(serve_dir)
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    println!("macOS Rust OS backend listening on http://{addr} (static: {static_dir})");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
