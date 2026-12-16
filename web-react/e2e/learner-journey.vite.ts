import { resolve } from "node:path";
import { defineConfig } from "vite";
import appConfig from "../vite.config";

const mode = process.env.NERIVA_E2E_MODE;
const origin = process.env.NERIVA_E2E_WEB_ORIGIN ?? "";
const fixture = process.env.NERIVA_E2E_GO_ORIGIN ?? "";
const runDir = process.env.NERIVA_E2E_RUN_DIR;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !runDir ||
    (mode !== "source-contract" && !/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture))) {
  throw new Error("Missing isolated loopback E2E settings");
}

export default defineConfig({
  ...appConfig,
  envDir: false,
  plugins: [
    {
      name: "neriva-learner-canonical-app-path",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const url = new URL(req.url ?? "/", origin);
          // Go serves both /app and /app/. Vite's public base normally
          // rejects a bare /app, which is the application's post-auth URL.
          if (url.pathname === "/app") req.url = "/app/" + url.search;
          next();
        });
      },
    },
    ...(appConfig.plugins ?? []),
  ],
  cacheDir: resolve(runDir, "vite-cache"),
  server: {
    host: "127.0.0.1",
    port: Number(new URL(origin).port),
    strictPort: true,
    hmr: false,
    watch: null,
    // Keep the frontend origin (and its cookie) rather than simulating requests.
    // In source mode no API target exists, including the usual dev backend :8080.
    proxy: mode === "source-contract" ? {} : { "/api": fixture, "/__e2e": fixture },
  },
});
