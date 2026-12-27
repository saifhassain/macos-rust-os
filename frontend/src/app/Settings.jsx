import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";

const OverviewTab = ({ sys }) => (
  <div className="flex items-start gap-8 py-8 px-8 justify-center max-w-2xl mx-auto">
    <div className="shrink-0">
      <img
        src="https://www.iclarified.com/images/news/97556/465566/465566.jpg"
        alt="macOS Rust OS"
        className="w-32 h-32 rounded-full object-cover"
      />
    </div>

    <div className="flex-1 text-sm">
      <h1 className="text-2xl font-normal text-white mb-0.5">macOS Tahoe · Rust OS</h1>
      <p className="text-emerald-300/80 text-xs mb-6 font-mono">
        {sys ? `${sys.backend} · RSS ${sys.server_rss_mb} MB` : "Connecting to Rust /api/sysinfo..."}
      </p>

      <div className="space-y-1.5">
        <div className="flex">
          <span className="text-white/50 w-28">Host</span>
          <span className="text-white/90 font-mono">{sys ? `${sys.hostname} (${sys.arch})` : "..."}</span>
        </div>
        <div className="flex">
          <span className="text-white/50 w-28">OS / Kernel</span>
          <span className="text-white/90">{sys ? `${sys.os_name} · ${sys.kernel}` : "..."}</span>
        </div>
        <div className="flex">
          <span className="text-white/50 w-28">Processor</span>
          <span className="text-white/90">{sys ? `${sys.cpu_brand} (${sys.cpu_count} vCPU · ${sys.cpu_pct}%)` : "..."}</span>
        </div>
        <div className="flex">
          <span className="text-white/50 w-28">Memory</span>
          <span className="text-white/90">{sys ? `${sys.ram_used_mb} / ${sys.ram_total_mb} MB (${sys.ram_pct}%)` : "..."}</span>
        </div>
        <div className="flex">
          <span className="text-white/50 w-28">Startup Disk</span>
          <span className="text-white/90">{sys ? `${sys.disk_used_gb} / ${sys.disk_total_gb} GB (${sys.disk_pct}%)` : "..."}</span>
        </div>
        <div className="flex">
          <span className="text-white/50 w-28">Uptime</span>
          <span className="text-white/90 font-mono">{sys ? sys.uptime_human : "..."}</span>
        </div>
        <div className="flex">
          <span className="text-white/50 w-28">Working Dir</span>
          <span className="text-white/90 font-mono text-xs">{sys ? sys.default_cwd : "..."}</span>
        </div>
      </div>
    </div>
  </div>
);

const StorageTab = ({ sys }) => {
  const pct = sys ? Math.min(100, Math.max(2, sys.disk_pct)) : 0;
  return (
    <div className="py-8 px-4">
      <div className="flex flex-col items-center gap-6">
        <div className="w-full max-w-lg">
          <div className="flex items-center gap-4 mb-4">
            <img
              src="https://s3.macosicons.com/macosicons/icons/noQGdBTTUN/lowResPngFile_ee0d968263286ed114178981b4bd5163_low_res_MacMiniM4-Disk-02.png"
              alt="Host Disk"
              className="w-16 h-16 rounded-lg object-contain bg-neutral-700"
            />
            <div>
              <h3 className="text-white font-medium">Live Host Volume</h3>
              <p className="text-white/50 text-sm">
                {sys ? `${sys.disk_used_gb} GB used of ${sys.disk_total_gb} GB (${sys.disk_pct}%)` : "Loading..."}
              </p>
            </div>
          </div>

          <div className="w-full h-8 bg-neutral-700 rounded-lg overflow-hidden flex mb-3">
            <div className="h-full bg-sky-500 transition-all duration-300" style={{ width: `${pct}%` }} title="Used" />
            <div className="h-full bg-neutral-600 flex-1" title="Available" />
          </div>
        </div>
      </div>
    </div>
  );
};

const ProcessesTab = ({ sys }) => (
  <div className="py-4 px-6">
    <table className="w-full text-left text-xs font-mono">
      <thead className="text-white/50 border-b border-white/10">
        <tr>
          <th className="py-2">PID</th>
          <th className="py-2">PROCESS</th>
          <th className="py-2 text-right">CPU %</th>
          <th className="py-2 text-right">RSS (MB)</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-white/5 text-white/85">
        {(sys?.procs || []).map((p) => (
          <tr key={p.pid} className="hover:bg-white/5">
            <td className="py-1.5 text-white/60">{p.pid}</td>
            <td className="py-1.5">{p.name}</td>
            <td className="py-1.5 text-right">{p.cpu_pct}%</td>
            <td className="py-1.5 text-right text-sky-300">{p.rss_mb} MB</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function Settings() {
  const [activeTab, setActiveTab] = useState("overview");
  const [sys, setSys] = useState(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch("/api/sysinfo");
        if (r.ok && alive) setSys(await r.json());
      } catch {}
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "storage", label: "Storage" },
    { id: "processes", label: "Processes" },
  ];

  return (
    <div className="h-full w-full bg-neutral-800/95 backdrop-blur-xl flex flex-col rounded-b-xl overflow-hidden">
      <div className="flex justify-center gap-1 pt-3 pb-2 bg-neutral-800/50 border-b border-white/5">
        {tabs.map((tab) => (
          <motion.button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-1.5 rounded-md text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "bg-white/15 text-white"
                : "text-white/60 hover:text-white/80 hover:bg-white/5"
            }`}
            whileTap={{ scale: 0.98 }}
          >
            {tab.label}
          </motion.button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {activeTab === "overview" && <OverviewTab sys={sys} />}
          {activeTab === "storage" && <StorageTab sys={sys} />}
          {activeTab === "processes" && <ProcessesTab sys={sys} />}
        </motion.div>
      </div>

      <div className="text-center py-3 border-t border-white/5">
        <p className="text-white/30 text-xs">
          macOS Web Simulator · Powered by Rust (axum + portable-pty + sysinfo)
        </p>
      </div>
    </div>
  );
}
