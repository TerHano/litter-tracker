import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // import.meta.dirname rather than __dirname: Vite's native config loader
    // does not provide the CommonJS globals.
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  server: {
    port: 5173,
    // Dev-only: lets the app call /api and /health on its own origin, so there
    // is no CORS round trip locally. In production the container serves the
    // built assets behind a proxy that does the same thing.
    proxy: {
      "/api": { target: "http://localhost:5433", changeOrigin: true },
      "/health": { target: "http://localhost:5433", changeOrigin: true },
    },
  },
});
