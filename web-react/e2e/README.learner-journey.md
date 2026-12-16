# NERIVA learner journey (local only)

From `web-react/` with the pinned project dependencies and Playwright Chromium already installed:

```powershell
node e2e/run-learner-journey.mjs
node e2e/run-learner-journey.mjs --mobile
node e2e/run-learner-journey.mjs --source-contract
node e2e/run-learner-journey.mjs --check-cleanup
```

- **Default: real local journey.** Source React through an ephemeral Vite server, production Go HTTP handlers backed by a new SQLite database, and synthetic model output in the Go test fixture. Registration, login, settings, lesson, repeat, enrollment, review and completion are real HTTP flows. Playwright does not mock any of those API responses. The runner compiles the test fixture using the existing Go toolchain/module cache, so it does not fetch dependencies or read a production configuration. The private fixture control advances only a single already-enrolled review marker. Neither browser nor system time is changed. No real model, credentials or users are used.
- **Mobile real journey:** `--mobile` repeats the same path at 390 ? 844, against a separately created fixture and database.
- **Source contract: explicitly mocked API.** Selects the existing desktop/mobile cases for delayed requests, service unavailability, locale changes, and account/lesson scope. It does not claim an integrated Go test and never proxies to the normal development server.

The runner prints a new temporary folder for each run. Go fixture data, Vite's cache and failed Playwright traces/screenshots go there; no app builds or HTML reports are written. Each mode uses one headless browser worker and binds only to loopback. On ordinary completion Playwright closes its browser and the runner stops its fixture. On a handled interruption the runner stops only the still-live child trees it started (the Go fixture is stopped by its own PID). `--check-cleanup` tests that policy with a disposable loopback parent and child, without launching a browser or reading any application data. An OS-level force kill of the runner itself cannot run its signal handler. Keep captured artifacts local: even though account data is synthetic, a trace can contain login request details. The suite deliberately does not test the live provider, CAPTCHA, production deployments, or PWA offline caching.
