import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 7_000 },
  workers: 2,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4175",
    trace: "retain-on-failure",
  },
  webServer: {
    command: process.env.NERIVA_TEST_SOURCE === "1"
      ? "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4175 --strictPort"
      : "npm run preview -- --strictPort",
    url: "http://127.0.0.1:4175/neriva.html",
    reuseExistingServer: !process.env.CI && process.env.NERIVA_TEST_SOURCE !== "1",
    timeout: 120_000,
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile-chromium", use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 } } },
  ],
});
