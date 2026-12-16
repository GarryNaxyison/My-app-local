import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://mc.yandex.ru/**", route => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("poliglot-cookie-consent", JSON.stringify({ version: 1, necessary: true, analyticsMarketing: false }));
  });
  await page.goto("/neriva.html?lang=ru");
});

test("refined landing keeps the original continuous dark backdrop", async ({ page }) => {
  await expect(page.locator("main.english-spark-landing")).toHaveCSS("background-color", "rgb(13, 16, 38)");
  await expect(page.locator(".landing-hero[data-field-guide]")).toHaveCount(0);
  await expect(page.locator(".landing-hero canvas")).toHaveCount(0);
  await expect(page.locator(".lesson-scenario")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator("#pricing")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".neriva-correction-sheet mark")).toHaveText("a");
  const indexLinks = await page.locator(".neriva-demo-index a").evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
  expect(indexLinks).toEqual(["#features", "#scenarios", "#examples"]);
  const samples = await page.locator("main > section[data-field-guide] > .section-copy h2, .neriva-correction-sheet dt").evaluateAll(nodes => {
    const luminance = (color: string) => {
      const channels = (color.match(/[0-9.]+/g) || []).slice(0, 3).map(value => {
        const v = Number(value) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    };
    const bg = luminance(getComputedStyle(document.querySelector("main")!).backgroundColor);
    return nodes.map(node => (luminance(getComputedStyle(node).color) + .05) / (bg + .05));
  });
  expect(samples.length).toBeGreaterThan(8);
  expect(Math.min(...samples)).toBeGreaterThanOrEqual(4.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test("every original scenario, device and mobile launcher still opens its real example", async ({ page }) => {
  const sets = [
    { section: "#scenarios", windows: ["aiTutor", "notes", "mistakes", "voice"] },
    { section: "#devices", windows: ["dashboard", "mobileHome", "telegram"] },
    { section: "#mobile-examples", windows: ["mobileHome", "mobileLesson", "mobileMistakes", "mobileVoice"] },
  ];
  for (const { section, windows } of sets) {
    const scope = page.locator(section);
    const launches = scope.locator(".showcase-launchers button");
    await expect(launches).toHaveCount(windows.length);
    for (const [index, kind] of windows.entries()) {
      const launcher = launches.nth(index);
      await expect(launcher.locator(".neriva-showcase-launch-copy small")).not.toBeEmpty();
      await launcher.click();
      const dialog = scope.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("tab").nth(index)).toHaveAttribute("aria-selected", "true");
      const panel = dialog.getByRole("tabpanel");
      if (kind === "telegram") {
        await expect(panel.locator(".showcase-telegram")).toContainText("@NERIVAapp_bot");
        await expect(panel.getByRole("link")).toHaveAttribute("href", "https://t.me/NERIVAapp_bot");
      } else {
        await expect(panel.locator(`[data-window="${kind}"] iframe`)).toHaveAttribute("src", /\/product-preview\.html\?view=.*&lang=ru/);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(launcher).toBeFocused();
    }
  }
});

test("all original feature previews and A4 print comparison still work", async ({ page }) => {
  const tabs = page.locator("#features").getByRole("tab");
  const kinds = ["aiTutor", "voice", "photo", "mistakes"];
  await expect(tabs).toHaveCount(kinds.length);
  for (const [index, kind] of kinds.entries()) {
    await tabs.nth(index).click();
    await expect(page.locator("#features").getByRole("tabpanel").locator(`[data-window="${kind}"] iframe`)).toBeAttached();
  }
  const samples = page.locator("#examples");
  await samples.getByRole("tab", { name: "Карточки слов" }).click();
  const panel = samples.getByRole("tabpanel");
  await expect(panel.locator(".showcase-print")).toContainText("reservation");
  await expect(panel.locator(".showcase-print")).toContainText("A4");
  await expect(panel.getByRole("link")).toHaveAttribute("href", "/app/?view=vocabulary");
});
