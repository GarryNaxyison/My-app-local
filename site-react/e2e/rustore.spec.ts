import { expect, test } from "@playwright/test";

test("Russian privacy policy covers Android data and retention", async ({ page }) => {
  await page.goto("/privacy.html?lang=ru");
  await expect(page.locator("main")).toContainText("мобильное приложение NERIVA для Android");
  await expect(page.locator("main")).toContainText("хеш пароля");
  await expect(page.getByRole("heading", { name: /Сроки хранения и удаление/ })).toBeVisible();
  await expect(page.locator("main")).toContainText("Настройки → Удалить аккаунт");
});

test("landing shows a RuStore release status before the app is published", async ({ page }) => {
  await page.goto("/neriva.html?lang=ru");
  const android = page.getByRole("region", { name: "NERIVA для Android" });
  if (process.env.VITE_RUSTORE_PUBLISHED === "true") {
    await expect(android.getByRole("link", { name: /RuStore/ })).toHaveAttribute("href", /rustore\.ru\/catalog\/app\/ru\.neriva\.app\b/);
  } else {
    await expect(android).toContainText("После публикации в RuStore");
    await expect(android.getByRole("link")).toHaveCount(0);
  }
});
