import { test, expect } from "./support.mjs";
import AxeBuilder from "@axe-core/playwright";

function qaClientIp(testInfo) {
  const key = `${testInfo.project.name}:${testInfo.title}`;
  const octet = key.split("").reduce((sum, char) => (sum + char.charCodeAt(0)) % 220, 0) + 20;
  return `203.0.113.${octet}`;
}

test.beforeEach(async ({ context }, testInfo) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": qaClientIp(testInfo) });
});

function isoDay(offset) {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

async function openPlaces(page, { budget = 1000, departure = "Москва" } = {}) {
  await page.goto("/ru/planner", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("guest-planner")).toBeVisible();
  await page.getByTestId("guest-departure").fill(departure);
  await page.getByTestId("guest-start-date").fill(isoDay(10));
  await page.getByTestId("guest-end-date").fill(isoDay(13));
  await page.getByTestId("guest-travelers").fill("2");
  await page.getByTestId("guest-budget").fill(String(budget));
  await page.getByTestId("guest-continue").click();
  await expect(page.locator('[data-testid^="guest-place-"]').first()).toBeVisible();
}

async function buildPreview(page, count = 1) {
  const places = page.locator('[data-testid^="guest-place-"]');
  await expect.poll(() => places.count()).toBeGreaterThanOrEqual(6);
  for (let index = 0; index < count; index += 1) await places.nth(index).click();
  await page.getByTestId("guest-build").click();
  await expect(page.getByTestId("guest-preview")).toBeVisible();
}

test("guest planner builds an honest one-place route across browser matrix", async ({ page }, testInfo) => {
  await openPlaces(page);
  await buildPreview(page);
  await expect(page.getByTestId("guest-route-degraded")).toHaveCount(0);
  await expect(page.getByTestId("guest-preview")).toContainText(/\d км/);
  await expect(page.getByTestId("guest-preview").locator("ol li")).toHaveCount(2);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "guest planner horizontal overflow").toBeLessThanOrEqual(2);
  await page.screenshot({ path: testInfo.outputPath("guest-planner-one-poi.png"), fullPage: true });
});

test("guest planner enforces five-place maximum and rejects the sixth in UI", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await openPlaces(page);
  const places = page.locator('[data-testid^="guest-place-"]');
  for (let index = 0; index < 5; index += 1) await places.nth(index).click();
  await places.nth(5).click();
  await expect(page.getByText("Лимит бесплатного маршрута — 5 точек. Удалите одну точку, чтобы добавить другую.", { exact: true })).toBeVisible();
  await expect(page.locator('[data-testid^="guest-place-"][aria-pressed="true"]')).toHaveCount(5);
  await page.getByTestId("guest-build").click();
  await expect(page.getByTestId("guest-preview").locator("ol li")).toHaveCount(6);
});

test("guest planner zero budget stays free and suggests walking", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await openPlaces(page, { budget: 0 });
  const places = page.locator('[data-testid^="guest-place-"]');
  await expect.poll(() => places.count()).toBeGreaterThan(0);
  // The price is written under the card, next to the button that selects it.
  for (const card of await places.all()) await expect(card.locator("..")).toContainText("Бесплатно");
  await places.first().click();
  await page.getByTestId("guest-build").click();
  await expect(page.getByTestId("guest-preview")).toContainText(/пеш|прогул/i);
});

test("guest planner shows provider degradation without invented route metrics", async ({ page, context }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await context.setExtraHTTPHeaders({ "x-forwarded-for": qaClientIp(testInfo), "x-qa-routing-mode": "timeout" });
  await openPlaces(page);
  await buildPreview(page);
  await expect(page.getByTestId("guest-route-degraded")).toBeVisible();
  await expect(page.getByTestId("guest-preview")).not.toContainText(/\d км/);
});

test("guest planner restores draft, supports history, and redirects save safely", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await openPlaces(page);
  await buildPreview(page);

  await page.goBack();
  await expect(page.locator('[data-testid^="guest-place-"]').first()).toBeVisible();
  await page.goForward();
  await expect(page.getByTestId("guest-preview")).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-testid^="guest-place-"]').first()).toBeVisible();
  await page.getByTestId("guest-build").click();
  await expect(page.getByTestId("guest-preview")).toBeVisible();
  await page.getByTestId("guest-save").click();
  await expect(page).toHaveURL(/\/ru\/auth\?redirect=%2Fru%2Fplanner%2Fimport$/);
});

test("guest planner direct locale routes render translated UI", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  const headings = {
    ru: "Соберите Беларусь по своим точкам",
    en: "Shape your own Belarus journey",
    be: "Збярыце Беларусь па сваіх кропках",
    zh: "按你的方式探索白俄罗斯",
  };
  for (const [locale, heading] of Object.entries(headings)) {
    const response = await page.goto(`/${locale}/planner`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("h1")).toHaveText(heading);
  }
});

test("guest planner leaves authenticated onboarding available", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  expect(process.env.QA_ORGANIZER_EMAIL).toBeTruthy();
  expect(process.env.QA_ORGANIZER_PASSWORD).toBeTruthy();
  await page.goto("/ru/auth?redirect=%2Fru%2Fonboarding", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Электронная почта").fill(process.env.QA_ORGANIZER_EMAIL);
  await page.getByLabel("Пароль").fill(process.env.QA_ORGANIZER_PASSWORD);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/ru\/(?:register|onboarding)(?:\?|$)/);
  await page.goto("/ru/onboarding", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/ru\/onboarding$/);
  await expect(page.getByRole("heading", { name: "С кем вы путешествуете?" })).toBeVisible();
});

test("guest planner has no serious accessibility violations", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await openPlaces(page);
  await buildPreview(page);
  const accessibility = await new AxeBuilder({ page }).analyze();
  const serious = accessibility.violations.filter((item) => ["critical", "serious"].includes(item.impact));
  expect(serious, "guest planner accessibility").toEqual([]);
});

test("guest planner remains usable at 320px", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await page.setViewportSize({ width: 320, height: 800 });
  await openPlaces(page);
  await buildPreview(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "320px horizontal overflow").toBeLessThanOrEqual(2);
  await page.screenshot({ path: testInfo.outputPath("guest-planner-320.png"), fullPage: true });
});
