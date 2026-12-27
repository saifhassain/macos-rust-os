import React, { useEffect, useRef, useState } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

export default function Terminal() {
  const containerRef = useRef(null);
  const wsRef = useRef(null);
  const termRef = useRef(null);
  const fitRef = useRef(null);
  const [status, setStatus] = useState("connecting");

  const connect = () => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch {}
    }
    setStatus("connecting");
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/pty`);
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus("live");
      if (fitRef.current && termRef.current) {
        try {
          fitRef.current.fit();
          ws.send(JSON.stringify({ type: "resize", cols: termRef.current.cols, rows: termRef.current.rows }));
        } catch {}
      }
    };
    ws.onmessage = (ev) => {
      if (termRef.current) termRef.current.write(ev.data);
    };
    ws.onclose = () => setStatus("disconnected");
    ws.onerror = () => setStatus("error");
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: '"JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace',
      theme: {
        background: "#121318",
        foreground: "#e5e7eb",
        cursor: "#38bdf8",
        selectionBackground: "rgba(56,189,248,0.28)",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(containerRef.current);
    termRef.current = term;
    fitRef.current = fit;

    const sendResize = () => {
      try {
        fit.fit();
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
        }
      } catch {}
    };

    const t = setTimeout(sendResize, 120);
    term.onData((data) => {
      if (wsRef.current?.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: "input", data }));
      }
    });

    const ro = new ResizeObserver(sendResize);
    ro.observe(containerRef.current);
    connect();

    return () => {
      clearTimeout(t);
      ro.disconnect();
      try { wsRef.current?.close(); } catch {}
      term.dispose();
    };
  }, []);

  const sendQuick = (cmd) => {
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: "input", data: cmd + "\n" }));
      termRef.current?.focus();
    }
  };

  return (
    <div className="h-full w-full bg-[#121318] text-white flex flex-col rounded-b-xl overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-neutral-900/90 border-b border-white/10 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`px-2 py-0.5 rounded-full font-mono text-[11px] ${
            status === "live" ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"
          }`}>
            Rust PTY: {status}
          </span>
          <button onClick={() => sendQuick("uname -a")} className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20">uname</button>
          <button onClick={() => sendQuick("ls -la")} className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20">ls -la</button>
          <button onClick={() => sendQuick("free -m")} className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20">memory</button>
          <button onClick={() => sendQuick("df -h /")} className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20">disk</button>
        </div>
        <button onClick={connect} className="px-2.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/30">
          Reconnect
        </button>
      </div>
      <div ref={containerRef} className="flex-1 p-1.5 overflow-hidden" />
    </div>
  );
}
