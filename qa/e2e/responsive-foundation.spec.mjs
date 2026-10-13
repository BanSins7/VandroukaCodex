import { test, expect } from "@playwright/test";

const email = process.env.QA_ORGANIZER_EMAIL;
const password = process.env.QA_ORGANIZER_PASSWORD;
const tripId = process.env.QA_RESPONSIVE_TRIP_ID;

async function authenticate(page) {
  await page.goto("/ru/auth", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Принять", exact: true }).click({ timeout: 1_500 }).catch(() => {});
  await page.getByLabel("Электронная почта", { exact: true }).fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await page.waitForURL(/\/ru\/(dashboard|register|onboarding)/, { timeout: 15_000 });
}

for (const width of [767, 768, 820, 1023, 1024, 1025]) {
  test(`dashboard navigation stays reachable at ${width}px`, async ({ page }) => {
    test.skip(!email || !password, "Disposable QA account required");
    await page.setViewportSize({ width, height: 860 });
    await authenticate(page);
    await page.goto("/ru/dashboard/planner", { waitUntil: "domcontentloaded" });
    const more = page.locator('[aria-controls="dashboard-more-drawer"]');
    if (width <= 1024) {
      await expect(more).toBeVisible();
      await more.click();
      await expect(page.locator("#dashboard-more-drawer")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator("#dashboard-more-drawer")).toHaveCount(0);
      await expect(more).toHaveAttribute("aria-expanded", "false");
    } else {
      await expect(more).toHaveCount(0);
      await expect(page.locator("aside nav").first()).toBeVisible();
    }
  });
}

for (const width of [767, 768, 820, 1024, 1025]) {
  test(`trip workspace drawer boundary at ${width}px`, async ({ page }) => {
    test.skip(!email || !password || !tripId, "Disposable QA account and trip required");
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page);
    await page.goto(`/ru/dashboard/trip/${tripId}/route`, { waitUntil: "domcontentloaded" });
    const menu = page.locator('[aria-controls="trip-workspace-navigation"]');
    const sidebar = page.locator("#trip-workspace-navigation");
    if (width <= 1024) {
      await expect(menu).toBeVisible();
      await expect(sidebar).toHaveAttribute("inert", "");
      await menu.click();
      await expect(sidebar).toBeVisible();
      await expect(sidebar).not.toHaveAttribute("inert", "");
      await page.keyboard.press("Escape");
      await expect(sidebar).toHaveAttribute("inert", "");
    } else {
      await expect(menu).toHaveCount(0);
      await expect(sidebar).toBeVisible();
    }
  });
}
