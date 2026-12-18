import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Where /api and /health go in dev. Defaults to the API on the host via
// `dotnet run` (5020, from api/Properties/launchSettings.json). `npm run
// dev:docker` points it at the api container's published port instead.
const apiTarget = process.env.API_PROXY_TARGET ?? "http://localhost:5020";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // import.meta.dirname rather than __dirname: Vite's native config loader
    // does not provide the CommonJS globals.
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  server: {
    port: 5173,
    // Proxying keeps every request same-origin, so CORS never applies
    // locally -- and the production nginx image does the same thing against
    // api:8080.
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
      "/health": { target: apiTarget, changeOrigin: true },
    },
  },
});
