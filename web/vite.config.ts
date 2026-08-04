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
    // Local dev topology: web here on 5173 and the API on the host via
    // `dotnet run` (5020, from api/Properties/launchSettings.json); only db
    // and ingester run in Docker. Proxying keeps every request same-origin, so
    // CORS never applies locally -- and the production nginx image does the
    // same thing against api:8080.
    proxy: {
      "/api": { target: "http://localhost:5020", changeOrigin: true },
      "/health": { target: "http://localhost:5020", changeOrigin: true },
    },
  },
});
