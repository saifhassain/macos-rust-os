import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const RUST_ADDR = "127.0.0.1:8765";

export default defineConfig({
  plugins: [tailwindcss(), react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http:" + "//" + RUST_ADDR,
        changeOrigin: true,
      },
      "/ws": {
        target: "ws:" + "//" + RUST_ADDR,
        ws: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "zustand"],
          "motion-vendor": ["framer-motion", "gsap", "@react-spring/web"],
          "icons-vendor": ["lucide-react", "react-icons"],
        },
      },
    },
  },
});
