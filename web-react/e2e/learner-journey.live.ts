import { expect, test, devices, type Page, type Response } from "@playwright/test";
import { randomBytes } from "node:crypto";

const cap = "lesson-text-transfer-v1";
const reviewsPath = "/api/learning-reviews?cap=" + cap;
const original = "I goed home yesterday.";
const repeat = "Yesterday, I went home.";
const wrongContext = "I went to the zoo on Monday.";
const newContext = "On Monday, I went to a museum.";
const password = "Synthetic-Only!74";
type Review = { id: string; source: string; title: string; status: string; text_transfer?: { instruction: string } };

function account() {
  return "e2e-" + randomBytes(6).toString("hex");
}

async function dismissNecessaryCookies(page: Page) {
  const consent = page.locator(".app-cookie-consent-banner");
  if (await consent.isVisible()) await consent.getByRole("button").first().click();
}

async function postVia(page: Page, path: string, action: () => Promise<void>): Promise<Response> {
  const [response] = await Promise.all([
    page.waitForResponse((value) => value.request().method() === "POST" && new URL(value.url()).pathname === path),
    action(),
  ]);
  expect(response.ok(), path + ": HTTP " + response.status()).toBeTruthy();
  return response;
}

async function signInForm(page: Page, login: string, registering: boolean) {
  const loginField = page.locator('input[name="login"]');
  await expect(loginField).toBeVisible();
  await dismissNecessaryCookies(page);
  if (registering) {
    await page.getByRole("link", { name: /^(Create account|Создать аккаунт|Создать учётную запись)$/i }).click();
  }
  const form = page.locator("form").filter({ has: loginField });
  await loginField.fill(login);
  await form.locator('input[name="password"]').fill(password);
  if (registering) {
    await form.locator('input[name="password_confirm"]').fill(password);
    await form.locator('input[name="privacy_consent"]').check();
  }
  const response = await postVia(page, "/api/auth/" + (registering ? "register" : "login"), () =>
    form.locator('button[type="submit"]').click(),
  );
  expect(await response.json()).toMatchObject({ authenticated: true, account: { login } });
  await expect(page).toHaveURL(/\/app\/?(?:[?#].*)?$/);
}

async function configureA2(page: Page, mobile: boolean) {
  const onboarding = page.locator(".onboarding-dialog-v2");
  await expect(onboarding).toBeVisible();
  await onboarding.locator("select").filter({ has: page.locator('option[value="A2"]') }).selectOption("A2");
  await onboarding.locator("select").filter({ has: page.locator('option[value="en"]') }).selectOption("en");
  const levelResponse = await postVia(page, "/api/settings", () => onboarding.locator('button[type="submit"]').click());
  expect(await levelResponse.json()).toMatchObject({ user: { learning_language: "en", level: "A2" } });
  await expect(onboarding).toHaveCount(0);
  const interfacePicker = page.locator(mobile ? ".mobile-language-select-v2" : ".v2-language-select");
  await expect(interfacePicker).toBeVisible();
  if ((await page.locator("html").getAttribute("lang")) !== "en") {
    await interfacePicker.getByRole("button").click();
    const localeResponse = await postVia(page, "/api/settings", () =>
      interfacePicker.getByRole("option", { name: "English", exact: true }).click(),
    );
    expect(await localeResponse.json()).toMatchObject({ user: { interface_language: "en" } });
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  }
}

async function currentReviews(page: Page): Promise<Review[]> {
  const response = await page.request.get(reviewsPath);
  expect(response.ok()).toBeTruthy();
  return (await response.json()).items;
}

test("registered learner repeats one correction and transfers it on the original Today row", async ({
  page, browser, baseURL, isMobile,
}) => {
  const login = account();
  const origin = new URL(baseURL!).origin;
  const control = process.env.NERIVA_E2E_CONTROL;
  if (!control || !process.env.NERIVA_E2E_GO_ORIGIN) throw new Error("Missing Go fixture; use the runner (do not mock this suite)");
  const localOnly = (context: ReturnType<Page["context"]>) => context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin ? route.continue() : route.abort("blockedbyclient");
  });
  await localOnly(page.context());
  const submits: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") submits.push(new URL(request.url()).pathname);
  });
  const hits = (path: string) => submits.filter((item) => item === path).length;
  const retryPath = "/api/lesson/text-retry";
  const enrollPath = "/api/lesson/text-transfer/enroll";
  const checkPath = "/api/lesson/text-transfer/check";
  let reviewID = "";

  await test.step("register, complete real onboarding, log out and sign back in", async () => {
    await page.goto("/app/login");
    await signInForm(page, login, true);
    await configureA2(page, isMobile);
    await postVia(page, "/api/auth/logout", () => page.getByRole("button", { name: "Log out", exact: true }).click());
    await expect(page).toHaveURL(/\/app\/login$/);
    await signInForm(page, login, false);
    const response = await page.request.get("/api/session");
    expect(response.ok()).toBeTruthy();
    expect(await response.json()).toMatchObject({
      authenticated: true, account: { login }, user: { interface_language: "en", learning_language: "en", level: "A2" },
    });
  });

  await test.step("answer a real ordinary lesson and open just its anchored correction", async () => {
    await page.goto("/app/?view=lesson");
    const started = await postVia(page, "/api/lesson/start", () => page.locator(".lesson-empty-v2 button").click());
    const task = await started.json();
    expect(task.lesson_attempt_id).toMatch(/^[a-f0-9]{32}$/);
    await expect(page.locator(".chat-interface")).toContainText(/went home yesterday/i);
    const composer = page.locator(".composer-panel-v2");
    await composer.locator("textarea").fill(original);
    const answered = await postVia(page, "/api/lesson/answer", () => composer.locator(".composer-submit-v2").click());
    expect(answered.request().headers()["x-neriva-lesson-attempt"]).toBe(task.lesson_attempt_id);
    expect(await answered.json()).toMatchObject({
      mistakes: expect.arrayContaining([expect.objectContaining({ word: "goed", correction: "went" })]),
      text_retry: { source_lesson_attempt_id: task.lesson_attempt_id },
    });
    const panel = page.locator(".lesson-result-summary .lesson-text-feedback");
    await expect(panel).toHaveCount(1);
    await expect(panel).toContainText(original);
    await expect(panel).toContainText(/Try saying this:\s+went/i);
    await panel.getByText("Why?", { exact: true }).click();
    await expect(panel.locator("details[open]")).toContainText(/past|went/i);
  });

  await test.step("only explicit check and consent schedule the same mistake (not immediate)", async () => {
    const panel = page.locator(".lesson-result-summary .lesson-text-feedback");
    await panel.getByRole("button", { name: "Practise in writing" }).click();
    const draft = panel.getByRole("textbox", { name: "Practice answer" });
    await expect(draft).toBeFocused();
    await draft.fill(repeat);
    await draft.press("Enter");
    const check = panel.getByRole("button", { name: "Check answer", exact: true });
    await expect(check).toBeEnabled();
    expect(hits(retryPath)).toBe(0);
    expect(hits(enrollPath)).toBe(0);

    const passed = await postVia(page, retryPath, () => check.click());
    expect(new URL(passed.url()).searchParams.get("cap")).toBe(cap);
    const payload = await passed.json();
    expect(payload.outcome).toBe("accepted");
    reviewID = payload.transfer_enrollment?.origin_review_id;
    expect(reviewID).toMatch(/^mistake:[a-f0-9]{64}$/);
    const originalRow = (await currentReviews(page)).find((row) => row.id === reviewID);
    expect(originalRow).toMatchObject({ id: reviewID, source: "mistake", title: "goed" });
    expect(originalRow?.text_transfer).toBeUndefined();
    await expect(panel.getByText("Answer accepted:", { exact: true })).toBeVisible();
    const plan = panel.getByRole("button", { name: "Schedule this practice" });
    await expect(plan).toBeVisible();
    expect(hits(enrollPath)).toBe(0);

    const enrolled = await postVia(page, enrollPath, () => plan.click());
    expect(new URL(enrolled.url()).searchParams.get("cap")).toBe(cap);
    expect(enrolled.request().postDataJSON()).toMatchObject({ origin_review_id: reviewID });
    const enrollment = await enrolled.json();
    expect(enrollment.status).toBe("scheduled");
    expect(Date.parse(enrollment.due_at) - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    await expect(panel.getByRole("status").filter({ hasText: "Practice scheduled" })).toBeFocused();
    expect(hits(enrollPath)).toBe(1);
  });

  const today = page.locator(".today-review").filter({ hasText: "goed" });
  const regular = today.getByRole("button", { name: "Fix the mistake" });
  const transfer = today.getByRole("button", { name: "Try in a new situation" });
  const home = () => "/app/?view=home&review=" + encodeURIComponent(reviewID);

  await test.step("the original Today row remains before due; then advance only its enrollment", async () => {
    await page.goto(home());
    await expect(today).toHaveCount(1);
    await expect(regular).toBeVisible();
    await expect(transfer).toHaveCount(0);

    const advanced = await page.request.post("/__e2e/advance", {
      headers: { Origin: origin, "X-Neriva-E2E-Control": control },
      data: { origin_review_id: reviewID },
    });
    expect(advanced.ok(), "exact enrolled marker advance").toBeTruthy();
    const same = (await currentReviews(page)).filter((row) => row.id === reviewID);
    expect(same).toHaveLength(1);
    expect(same[0]).toMatchObject({ id: reviewID, status: "due", text_transfer: { instruction: /museum.*Monday/i } });
    await page.goto(home());
    await expect(today).toHaveCount(1);
    await expect(regular).toBeVisible();
    await expect(transfer).toBeVisible();
  });

  await test.step("another signed-in browser context does not see the first account's review", async () => {
    const other = await browser.newContext({
      ...(isMobile ? { ...devices["Pixel 5"], viewport: { width: 390, height: 844 } } : {}),
      baseURL, locale: "en-US", serviceWorkers: "block",
    });
    try {
      await localOnly(other);
      const visitor = await other.newPage();
      await visitor.goto("/app/login");
      await signInForm(visitor, account(), true);
      await configureA2(visitor, isMobile);
      expect((await currentReviews(visitor)).some((row) => row.id === reviewID)).toBe(false);
      await visitor.goto(home());
      await expect(visitor.locator(".today-review")).toContainText("Review unavailable");
      expect((await currentReviews(page)).some((row) => row.id === reviewID && row.text_transfer)).toBe(true);
    } finally {
      await other.close();
    }
  });

  await test.step("outside the narrow rule keeps the row and draft; supported transfer consumes it", async () => {
    await transfer.click();
    await expect(today).toContainText(/museum.*Monday/i);
    const draft = today.getByRole("textbox", { name: "Answer in the new situation" });
    const check = today.getByRole("button", { name: "Check new answer" });
    await expect(draft).toBeFocused();
    await draft.fill(wrongContext);
    await draft.press("Enter");
    await expect(check).toBeEnabled();
    expect(hits(checkPath)).toBe(0);
    const unsupported = await postVia(page, checkPath, () => check.click());
    expect(await unsupported.json()).toMatchObject({ outcome: "not_checked" });
    expect(unsupported.request().postDataJSON()).toMatchObject({ origin_review_id: reviewID });
    await expect(today.getByText("Answer not checked:", { exact: true })).toBeVisible();
    await expect(draft).toHaveValue(wrongContext + "\n");
    await expect(regular).toBeVisible();
    expect((await currentReviews(page)).filter((row) => row.id === reviewID)).toHaveLength(1);

    await draft.fill(newContext);
    const accepted = await postVia(page, checkPath, () => check.click());
    expect(await accepted.json()).toMatchObject({ outcome: "accepted" });
    expect(accepted.request().postDataJSON()).toMatchObject({ origin_review_id: reviewID, text: newContext });
    await expect(today.getByRole("heading", { name: "Review complete" })).toBeVisible();
    await expect(today.getByText("Answer accepted. No XP is awarded.", { exact: true })).toBeVisible();
    await expect(regular).toHaveCount(0);
    expect((await currentReviews(page)).filter((row) => row.id === reviewID)).toHaveLength(0);
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(storage).not.toContain(newContext);
    expect(storage).not.toContain(repeat);
  });
});
