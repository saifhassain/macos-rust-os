import React, { useEffect, useState } from "react";
import { Folder, FileText, ArrowUp, RefreshCw, Plus, FolderPlus, Trash2, Save } from "lucide-react";

export default function LinuxFiles() {
  const [cwd, setCwd] = useState("");
  const [parent, setParent] = useState("");
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [openPath, setOpenPath] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState("");

  const loadDir = async (path = "") => {
    setError("");
    try {
      const url = path ? `/api/fs/list?path=${encodeURIComponent(path)}` : "/api/fs/list";
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error || "Failed to list directory");
        return;
      }
      setCwd(data.path);
      setParent(data.parent);
      setEntries(data.entries || []);
    } catch (e) {
      setError(String(e));
    }
  };

  useEffect(() => {
    loadDir();
  }, []);

  const openFile = async (path) => {
    setStatus("Loading...");
    const res = await fetch(`/api/fs/read?path=${encodeURIComponent(path)}`);
    const data = await res.json();
    if (!res.ok || data.error) {
      setStatus("Error: " + (data.error || "read failed"));
      return;
    }
    setOpenPath(data.path);
    setContent(data.content || "");
    setStatus(`${data.size} B`);
  };

  const saveFile = async () => {
    if (!openPath) return;
    const res = await fetch("/api/fs/write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: openPath, content }),
    });
    const data = await res.json();
    setStatus(data.ok ? `Saved (${data.size} B)` : `Error: ${data.error}`);
    loadDir(cwd);
  };

  const makeDir = async () => {
    const name = window.prompt("New folder name:");
    if (!name) return;
    const sep = cwd.includes("\\") ? "\\" : "/";
    const target = cwd.replace(/[\\/]+$/, "") + sep + name;
    await fetch("/api/fs/mkdir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: target }),
    });
    loadDir(cwd);
  };

  const makeFile = async () => {
    const name = window.prompt("New file name:", "hello.py");
    if (!name) return;
    const sep = cwd.includes("\\") ? "\\" : "/";
    const target = cwd.replace(/[\\/]+$/, "") + sep + name;
    await fetch("/api/fs/write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: target, content: "" }),
    });
    loadDir(cwd);
    openFile(target);
  };

  const delItem = async (path) => {
    if (!window.confirm(`Delete ${path}?`)) return;
    await fetch("/api/fs/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    if (openPath === path) {
      setOpenPath("");
      setContent("");
    }
    loadDir(cwd);
  };

  const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

  return (
    <div className="h-full w-full bg-neutral-900/95 text-white flex flex-col rounded-b-xl overflow-hidden text-xs">
      <div className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800/80 border-b border-white/10">
        <button onClick={() => loadDir(parent)} className="p-1.5 rounded bg-white/10 hover:bg-white/20" title="Up"><ArrowUp size={13} /></button>
        <button onClick={() => loadDir(cwd)} className="p-1.5 rounded bg-white/10 hover:bg-white/20" title="Refresh"><RefreshCw size={13} /></button>
        <input
          value={cwd}
          onChange={(e) => setCwd(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && loadDir(cwd)}
          className="flex-1 px-2.5 py-1 rounded bg-black/40 border border-white/15 font-mono text-xs text-white/90 outline-none"
        />
        <button onClick={makeFile} className="flex items-center gap-1 px-2 py-1 rounded bg-sky-500/25 hover:bg-sky-500/40 text-sky-200"><Plus size={12} />File</button>
        <button onClick={makeDir} className="flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20"><FolderPlus size={12} />Dir</button>
      </div>
      {error && <div className="px-3 py-1.5 bg-red-500/20 text-red-200 border-b border-red-400/20">{error}</div>}
      <div className="flex-1 flex overflow-hidden">
        <div className="w-1/2 border-r border-white/10 overflow-y-auto p-1.5 space-y-0.5">
          {entries.map((it) => (
            <div
              key={it.path}
              onClick={() => (it.is_dir ? loadDir(it.path) : openFile(it.path))}
              className={`flex items-center justify-between px-2 py-1.5 rounded cursor-pointer hover:bg-white/10 ${openPath === it.path ? "bg-sky-500/20" : ""}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {it.is_dir ? <Folder size={14} className="text-sky-400 shrink-0" /> : <FileText size={14} className="text-white/60 shrink-0" />}
                <span className="truncate">{it.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-white/40 font-mono text-[11px]">{it.is_dir ? "dir" : fmtSize(it.size)}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); delItem(it.path); }}
                  className="p-1 rounded hover:bg-red-500/30 text-white/50 hover:text-red-300"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="w-1/2 flex flex-col bg-[#121318]">
          <div className="flex items-center justify-between px-2.5 py-1.5 bg-neutral-800/60 border-b border-white/10">
            <span className="font-mono text-[11px] text-white/70 truncate">{openPath || "Click a file to view/edit"}</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-white/40 text-[11px]">{status}</span>
              {openPath && (
                <button onClick={saveFile} className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200">
                  <Save size={12} />Save
                </button>
              )}
            </div>
          </div>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            spellCheck={false}
            placeholder="Select any file on the left to inspect or edit it live on the Rust host..."
            className="flex-1 w-full p-3 bg-transparent text-white/90 font-mono text-xs outline-none resize-none"
          />
        </div>
      </div>
    </div>
  );
}
