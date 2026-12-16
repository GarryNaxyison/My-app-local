import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

const sourceContract = process.env.NERIVA_E2E_MODE === "source-contract";
const liveMobile = process.env.NERIVA_E2E_MODE === "live-mobile";
const origin = process.env.NERIVA_E2E_WEB_ORIGIN ?? "";
const runDir = process.env.NERIVA_E2E_RUN_DIR;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !runDir) {
  throw new Error("Run through node e2e/run-learner-journey.mjs (isolated output and loopback only).");
}

export default defineConfig({
  testDir: ".",
  testMatch: sourceContract ? "web-smoke.spec.ts" : "learner-journey.live.ts",
  grep: sourceContract ? /ordinary lesson (private text check|transfer)/ : undefined,
  outputDir: resolve(runDir, "playwright"),
  snapshotDir: resolve(runDir, "snapshots"),
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 12_000 },
  reporter: "list",
  use: {
    baseURL: origin,
    headless: true,
    locale: "en-US",
    serviceWorkers: "block",
    actionTimeout: 15_000,
    navigationTimeout: 25_000,
    launchOptions: { args: ["--disable-gpu"] },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: sourceContract ? [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile-chromium", use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 } } },
  ] : liveMobile ? [
    { name: "learner-mobile-chromium", use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 } } },
  ] : [
    { name: "learner-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    cwd: resolve(import.meta.dirname, ".."),
    command: "node node_modules/vite/bin/vite.js --config e2e/learner-journey.vite.ts",
    url: origin + "/app/",
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
