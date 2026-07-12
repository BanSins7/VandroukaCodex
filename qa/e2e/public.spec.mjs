import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const routes = ["/", "/ru/auth", "/ru/register", "/ru/dashboard/trips", "/ru/dashboard/news", "/ru/dashboard/friends", "/ru/dashboard/profile", "/ru/tariffs"];

for (const route of routes) {
  test(`${route} renders without fatal UI errors`, async ({ page }, testInfo) => {
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), route).toBeLessThan(400);
    if (["/ru/auth", "/ru/register"].includes(route)) {
      await expect(page.locator("h1")).toBeVisible();
    }
    await expect(page.locator("body")).not.toBeEmpty();
    await expect(page.locator("body")).not.toHaveText("");
    const state = await page.evaluate(() => ({
      text: document.body.innerText.trim().slice(0, 500),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(state.text.length, `${route} blank`).toBeGreaterThan(10);
    expect(state.overflow, `${route} horizontal overflow`).toBeLessThanOrEqual(2);
    const fatal = errors.filter((message) => !/favicon|hydration.*extension/i.test(message));
    expect(fatal, `${route} console errors`).toEqual([]);
    if (["/ru/auth", "/ru/dashboard/trips"].includes(route) && testInfo.project.name.startsWith("chromium")) {
      const accessibility = await new AxeBuilder({ page }).analyze();
      const serious = accessibility.violations.filter((item) => ["critical", "serious"].includes(item.impact));
      expect(serious, `${route} accessibility`).toEqual([]);
    }
  });
}

test("locale routes render", async ({ page }) => {
  for (const locale of ["ru", "en", "be", "zh"]) {
    const response = await page.goto(`/${locale}/auth`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("h1")).toBeVisible();
  }
});
