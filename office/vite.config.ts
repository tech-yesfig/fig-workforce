import { defineConfig, loadEnv } from "vite";

// The office talks to the workforce API (uv run workforce serve) through this proxy in development.
const api = process.env.WORKFORCE_API ?? "http://127.0.0.1:8000";

export default defineConfig(({ mode }) => {
  // Office settings from the project's .env (one folder up). Only WORKFORCE_OFFICE_* keys are
  // read, so no secret from that file can reach the browser bundle.
  const env = loadEnv(mode, "..", "WORKFORCE_OFFICE_");
  return {
    define: {
      // "2d" (default) or "3d": which office to draw. See src/office3d/setting.ts.
      __OFFICE_RENDERER__: JSON.stringify(env.WORKFORCE_OFFICE_RENDERER ?? "2d"),
    },
    server: {
      port: 5173,
      proxy: {
        "/api": api,
        "/ws": { target: api.replace(/^http/, "ws"), ws: true },
      },
    },
    build: { chunkSizeWarningLimit: 2000 },
  };
});
