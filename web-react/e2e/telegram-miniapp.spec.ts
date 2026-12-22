import { expect, test, type Page } from "@playwright/test";

const path = "/api/auth/telegram/mini-app";
const proof = "auth_date=1700000000&query_id=synthetic_ui_fixture&hash=not_a_real_signature";
const launch = `#show=weekly&tgWebAppData=${encodeURIComponent(proof)}&tgWebAppVersion=8.0&tgWebAppPlatform=android`;
const learner = (login = "fixture-learner") => ({
  authenticated: true,
  account: { login, password_set: true, profile_ready: true },
  user: { interface_language: "ru", learning_language: "en", level: "A2", created_at: "2026-12-01T00:00:00Z" },
});

async function stubApp(page: Page, current: () => unknown = () => ({ authenticated: false })) {
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return route.abort();
    if (url.pathname === "/api/session") return route.fulfill({ json: current() });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
  await page.addInitScript(() => localStorage.setItem("poliglot-auth-language", "ru"));
}

async function sdk(page: Page) {
  await page.addInitScript((initData) => {
    const target = window as Window & { Telegram?: unknown; readyCalls?: number };
    target.readyCalls = 0;
    target.Telegram = { WebApp: { initData, ready: () => { target.readyCalls = (target.readyCalls || 0) + 1; } } };
  }, proof);
}

const offer = (page: Page) => page.getByRole("region", { name: "Вход в мини-приложение Telegram" });
const telegramSubmit = (page: Page) => offer(page).getByRole("button", { name: "Войти через Telegram", exact: true });
const consent = (page: Page) => offer(page).getByRole("checkbox");

test("Mini App waits for distinct consent, scrubs its launch and posts proof once", async ({ page }) => {
  let authenticated = false;
  await stubApp(page, () => authenticated ? learner() : { authenticated: false });
  await sdk(page);
  const requests: string[] = [];
  await page.route(`**${path}`, async route => {
    const request = route.request();
    requests.push(request.method());
    expect(new URL(request.url()).search).toBe("");
    expect(request.headers()["referer"]).toBeUndefined();
    if (request.method() === "GET") return route.fulfill({ json: { enabled: true } });
    expect(request.postDataJSON()).toEqual({ init_data: proof });
    expect(request.headers()["content-type"]).toContain("application/json");
    authenticated = true;
    return route.fulfill({ json: learner() });
  });
  await page.goto(`/app/${launch}`);
  await expect(offer(page)).toBeVisible();
  await expect(offer(page).getByRole("link", { name: /Политика/ })).toHaveAttribute("href", /https:\/\/neriva\.ru\/privacy\.html/);
  await expect(consent(page)).not.toBeChecked();
  await expect(telegramSubmit(page)).toBeDisabled();
  expect(new URL(page.url()).hash).toBe("#show=weekly");
  expect(requests).toEqual(["GET"]);
  await expect.poll(() => page.evaluate(() => (window as Window & { readyCalls?: number }).readyCalls)).toBe(1);
  await consent(page).press("Space");
  await expect(telegramSubmit(page)).toBeEnabled();
  expect(requests).toEqual(["GET"]);
  await telegramSubmit(page).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect(page.locator("#learning-main")).toBeVisible();
  expect(requests).toEqual(["GET", "POST"]);
  expect(await page.evaluate((raw) => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)].some(text => text.includes(raw)), proof)).toBe(false);
});

test("Mini App disabled or an untrusted copied fragment never offers or sends Telegram sign-in", async ({ page }) => {
  await stubApp(page);
  let reads = 0;
  let posts = 0;
  await page.route(`**${path}`, route => {
    if (route.request().method() === "GET") reads++;
    else posts++;
    return route.fulfill({ json: { enabled: false } });
  });
  await page.goto(`/app/login${launch}`);
  await expect(page.locator('input[name="login"]')).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#show=weekly");
  expect(reads).toBe(0);
  await sdk(page);
  const checked = page.waitForResponse(response => response.url().endsWith(path));
  await page.goto(`/app/login?testLaunch=disabled${launch}`);
  await checked;
  await expect(offer(page)).toHaveCount(0);
  await expect(page.locator('input[name="login"]')).toBeVisible();
  expect(reads).toBe(1);
  expect(posts).toBe(0);
});

test("Mini App never checks its capability in an ordinary browser or replaces a signed-in account", async ({ page }) => {
  let session: unknown = { authenticated: false };
  await stubApp(page, () => session);
  const requests: string[] = [];
  await page.route(`**${path}`, route => {
    requests.push(route.request().method());
    return route.fulfill({ json: { enabled: true } });
  });
  await page.goto("/app/login");
  await expect(page.locator('input[name="login"]')).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
  session = learner("existing-learner");
  await sdk(page);
  await page.goto(`/app/${launch}`);
  await expect(page.locator("#learning-main")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#show=weekly");
  await expect(offer(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("Mini App decline and a session conflict both leave ordinary sign-in without trying again", async ({ page }) => {
  await stubApp(page);
  await sdk(page);
  const requests: string[] = [];
  await page.route(`**${path}`, route => {
    requests.push(route.request().method());
    return route.request().method() === "GET" ? route.fulfill({ json: { enabled: true } })
      : route.fulfill({ status: 409, json: { error: { code: "telegram_miniapp_session_conflict", message: "Fixture detail must not be shown" } } });
  });
  await page.goto(`/app/login${launch}`);
  await offer(page).getByRole("button", { name: "Обычный вход" }).press("Enter");
  await expect(offer(page)).toHaveCount(0);
  await expect(page.locator('input[name="login"]')).toBeVisible();
  expect(requests).toEqual(["GET"]);
  await page.goto(`/app/login?testLaunch=reopen${launch}`);
  await consent(page).press("Space");
  await telegramSubmit(page).press("Enter");
  await expect(offer(page).getByRole("status")).toContainText(/откройте NERIVA заново/i);
  await expect(page.getByText("Fixture detail must not be shown")).toHaveCount(0);
  await expect(telegramSubmit(page)).toHaveCount(0);
  await expect(page.locator('input[name="login"]')).toBeVisible();
  expect(requests).toEqual(["GET", "GET", "POST"]);
});

test("Mini App ignores a late success after a different browser session is verified", async ({ page }) => {
  let current: unknown = { authenticated: false };
  await stubApp(page, () => current);
  await sdk(page);
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  const requests: string[] = [];
  await page.route(`**${path}`, async route => {
    requests.push(route.request().method());
    if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } });
    await delayed;
    await route.fulfill({ json: learner("stale-proof-learner") }).catch(() => undefined);
  });
  try {
    await page.goto(`/app/${launch}`);
    await consent(page).press("Space");
    await telegramSubmit(page).press("Enter");
    await expect.poll(() => requests).toEqual(["GET", "POST"]);
    current = learner("current-verified-learner");
    await page.evaluate(() => {
      const key = "neriva-auth-change-v1";
      localStorage.setItem(key, "synthetic-other-session");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    });
    await expect(page.locator("#learning-main")).toBeVisible();
    release();
    await expect(page.getByText("stale-proof-learner", { exact: true })).toHaveCount(0);
    await expect(offer(page)).toHaveCount(0);
    expect(requests).toEqual(["GET", "POST"]);
  } finally { release(); }
});
