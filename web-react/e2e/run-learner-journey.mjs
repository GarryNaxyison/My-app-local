import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";

const [flag, ...extras] = process.argv.slice(2);
if (extras.length || (flag && !["--source-contract", "--mobile", "--check-cleanup"].includes(flag))) {
  throw new Error("Usage: node e2e/run-learner-journey.mjs [--source-contract | --mobile | --check-cleanup]");
}
const sourceContract = flag === "--source-contract";
const cleanupCheck = flag === "--check-cleanup";
const web = fileURLToPath(new URL("../", import.meta.url));
const repo = fileURLToPath(new URL("../../", import.meta.url));
const run = await mkdtemp(join(tmpdir(), "neriva-learner-"));
const children = new Set();
const windows = process.platform === "win32";
let interrupted = false;
const originFile = join(run, "go-origin.txt");
const token = randomBytes(24).toString("hex");
const env = {
  ...process.env,
  VITE_API_BASE: "",
  NERIVA_E2E_MODE: sourceContract ? "source-contract" : flag === "--mobile" ? "live-mobile" : "live",
  NERIVA_E2E_RUN_DIR: run,
};
delete env.NERIVA_E2E_CONTROL;
delete env.NERIVA_E2E_GO_ORIGIN;
delete env.NERIVA_E2E_PORT_FILE;

function child(file, args, cwd, childEnv, tree = true) {
  if (interrupted) throw new Error("Learner test was interrupted");
  // Separate POSIX group; Windows tracks the exact owned root PID instead.
  const proc = spawn(file, args, {
    cwd, env: childEnv, stdio: "inherit", windowsHide: true, detached: tree && !windows,
  });
  const entry = { proc, tree, stop: undefined, done: undefined };
  children.add(entry);
  entry.done = new Promise((resolve, reject) => {
    proc.once("error", reject);
    proc.once("close", (code, signal) => {
      children.delete(entry);
      resolve(code ?? (signal ? 130 : 1));
    });
  });
  return entry;
}

function alive({ proc }) {
  return Number.isInteger(proc.pid) && proc.pid > 0 && proc.exitCode === null && proc.signalCode === null;
}

async function stopWindowsTree(entry) {
  if (!children.has(entry) || !alive(entry)) return;
  const which = join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
  const killer = spawn(which, ["/PID", String(entry.proc.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  const result = await Promise.race([
    new Promise((resolve) => {
      killer.once("error", () => resolve(1));
      killer.once("close", resolve);
    }),
    pause(3_000, 1, { ref: false }),
  ]);
  if (result !== 0 && alive(entry)) {
    if (killer.exitCode === null && killer.signalCode === null) killer.kill();
    console.warn("Could not confirm owned Windows process-tree cleanup; stopping its known root directly.");
    entry.proc.kill();
  }
}

function stop(entry) {
  if (entry.stop) return entry.stop;
  entry.stop = (async () => {
    if (!children.has(entry) || !alive(entry)) return;
    if (!entry.tree) {
      entry.proc.kill();
    } else if (windows) {
      await stopWindowsTree(entry);
    } else {
      try {
        process.kill(-entry.proc.pid, "SIGTERM");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
    const closed = await Promise.race([entry.done.then(() => true, () => true), pause(3_000, false, { ref: false })]);
    if (!closed && alive(entry)) {
      if (entry.tree && !windows) process.kill(-entry.proc.pid, "SIGKILL");
      else entry.proc.kill();
    }
  })();
  return entry.stop;
}

function stopOwned() {
  return Promise.all([...children].map(stop));
}

// Exercises the same tree cleanup with a disposable, entirely local descendant
// that would otherwise hold a listening socket open indefinitely.
async function checkCleanup() {
  const marker = join(run, "cleanup-probe-origin.txt");
  const grandchild = [
    "const http = require('node:http'), fs = require('node:fs');",
    "const server = http.createServer((_, res) => res.end('owned-probe'));",
    "server.listen(0, '127.0.0.1', () => fs.writeFileSync(process.argv[1], 'http://127.0.0.1:' + server.address().port, { flag: 'wx' }));",
  ].join(" ");
  const parent = [
    "const { spawn } = require('node:child_process');",
    "spawn(process.execPath, ['-e', " + JSON.stringify(grandchild) + ", process.argv[1]], { windowsHide: true, stdio: 'ignore' });",
    "setInterval(() => {}, 1_000);",
  ].join(" ");
  const probe = child(process.execPath, ["-e", parent, marker], run, env);
  const probeOrigin = async () => (await readFile(marker, "utf8").catch(() => "")).trim();
  const responding = async (origin) => /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) &&
    (await fetch(origin, { signal: AbortSignal.timeout(800) }).then((r) => r.text()).catch(() => "")) === "owned-probe";
  const deadline = Date.now() + 5_000;
  let url = "";
  while (Date.now() < deadline) {
    url = await probeOrigin();
    if (await responding(url)) break;
    await pause(80);
  }
  if (!(await responding(url))) throw new Error("The disposable child did not open its loopback socket");
  await stop(probe);
  if (alive(probe) || await responding(url)) throw new Error("Owned process-tree cleanup left a live descendant");
  console.log("Owned parent/descendant cleanup: PASS");
}

async function unusedWebOrigin() {
  const server = createServer();
  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
  await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  return "http://127.0.0.1:" + port;
}

const interrupt = () => {
  interrupted = true;
  process.exitCode = 130;
  void stopOwned().catch((error) => console.error("Learner cleanup failed:", error.message));
};
process.on("SIGINT", interrupt);
process.on("SIGTERM", interrupt);

console.log(`NERIVA learner: ${cleanupCheck ? "OWNED PROCESS CLEANUP" : sourceContract ? "SOURCE, mocked API" : "LIVE, Go/SQLite and synthetic model only"}`);
console.log(`Isolated artifacts (including temporary synthetic data): ${run}`);
let fixture;
try {
  if (cleanupCheck) {
    await checkCleanup();
  } else {
    env.NERIVA_E2E_WEB_ORIGIN = await unusedWebOrigin();
  }
  if (!sourceContract && !cleanupCheck) {
    const executable = join(run, process.platform === "win32" ? "neriva-journey.test.exe" : "neriva-journey.test");
    const result = await child("go", ["test", "-c", "-o", executable, "."], repo, {
      ...env, GOPROXY: "off", GOSUMDB: "off", GOTOOLCHAIN: "local", GIT_TERMINAL_PROMPT: "0",
    }).done;
    if (result !== 0) throw new Error("Could not compile the Go test fixture (requires cached Go modules).");
    fixture = child(executable, ["-test.run", "^TestLearnerJourneyFixtureServer$", "-test.v"], run, {
      ...env,
      TEMP: run,
      TMP: run,
      TMPDIR: run,
      NERIVA_E2E_CONTROL: token,
      NERIVA_E2E_PORT_FILE: originFile,
      NERIVA_E2E_BROWSER_ORIGIN: env.NERIVA_E2E_WEB_ORIGIN,
    }, false);
    const deadline = Date.now() + 25_000;
    while (true) {
      const origin = (await readFile(originFile, "utf8").catch(() => "")).trim();
      if (/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) {
        const ready = await fetch(origin + "/__e2e/ready", { signal: AbortSignal.timeout(1_000) }).catch(() => null);
        if (ready?.ok) {
          env.NERIVA_E2E_GO_ORIGIN = origin;
          break;
        }
      }
      if (fixture.proc.exitCode !== null || Date.now() >= deadline) throw new Error("Go learner fixture did not become ready");
      await Promise.race([pause(100), fixture.done.then(() => { throw new Error("Go learner fixture exited early"); })]);
    }
    env.NERIVA_E2E_CONTROL = token;
  }
  if (!cleanupCheck) {
    const result = await child(process.execPath, [
      join(web, "node_modules", "@playwright", "test", "cli.js"),
      "test", "--config", "e2e/learner-journey.config.ts",
    ], web, env).done;
    process.exitCode = interrupted ? 130 : result;
  }
} finally {
  await stopOwned();
  await fixture?.done;
  process.off("SIGINT", interrupt);
  process.off("SIGTERM", interrupt);
}
