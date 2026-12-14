import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

test("worker update preserves a working offline shell until all new assets load", async ({page, context}) => {
  const worker = readFileSync("public/offline-deck-sw.js", "utf8");
  let version = "old";
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.url?.startsWith("/app/sw.js")) {
      res.setHeader("Content-Type", "application/javascript");
      res.end(worker.replace(/neriva-app-static-v[0-9]+/, "neriva-app-static-" + version));
    } else if (req.url?.endsWith(".js")) {
      res.setHeader("Content-Type", version === "broken" ? "text/html" : "application/javascript");
      res.end(version === "broken" ? "<html>Error</html>" : "document.body.dataset.loaded = 'yes'");
    } else {
      res.setHeader("Content-Type", "text/html");
      res.end(`<body>${version}<script src="/app/assets/${version}-12345678.js"></script></body>`);
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing local port");
    const base = "http://127.0.0.1:" + address.port;
    await page.goto(base + "/app/");
    const install = () => page.evaluate(async version => {
      const registration = await navigator.serviceWorker.register("/app/sw.js?" + version, {updateViaCache:"none"});
      const candidate = registration.installing || registration.waiting || registration.active!;
      return new Promise<string>(resolve => {
        function check() {
          if (["activated","redundant"].includes(candidate.state)) resolve(candidate.state);
        }
        candidate.addEventListener("statechange", check);
        check();
      });
    }, version);
    expect(await install()).toBe("activated");
    await page.evaluate(() => caches.open("unrelated").then(() => true));
    version = "broken";
    expect(await install()).toBe("redundant");
    await context.setOffline(true);
    await page.goto(base + "/app/?offline=1");
    await expect(page.locator("body")).toHaveText("old");
    await expect(page.locator("body")).toHaveAttribute("data-loaded","yes");
    await context.setOffline(false);
    version = "new";
    expect(await install()).toBe("activated");
    await context.setOffline(true);
    await page.goto(base + "/app/?offline=2");
    await expect(page.locator("body")).toHaveText("new");
    await expect(page.locator("body")).toHaveAttribute("data-loaded","yes");
    expect((await page.evaluate(() => caches.keys())).sort()).toEqual(["neriva-app-static-new","unrelated"]);
  } finally {
    await context.setOffline(false);
    server.close();
    server.closeAllConnections();
  }
});
