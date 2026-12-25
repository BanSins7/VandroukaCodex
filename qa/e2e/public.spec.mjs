import { test, expect } from "./support.mjs";
import AxeBuilder from "@axe-core/playwright";

const routes = ["/", "/ru/auth", "/ru/register", "/ru/planner", "/ru/dashboard/trips", "/ru/dashboard/news", "/ru/dashboard/friends", "/ru/dashboard/profile", "/ru/tariffs"];

for (const route of routes) {
  test(`${route} renders without fatal UI errors`, async ({ page }, testInfo) => {
    const errors = [];
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const location = message.location();
      // 404 is the normal answer when no CMS page replaces the built-in text.
      if (/404/.test(message.text()) && location.url?.includes("/api/cms/pages/")) return;
      errors.push(`${message.text()}${location.url ? ` @ ${location.url}:${location.lineNumber ?? 0}` : ""}`);
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), route).toBeLessThan(400);
    if (["/ru/auth", "/ru/register"].includes(route)) {
      await expect(page.locator("h1")).toBeVisible();
    }
    await expect(page.locator("body")).not.toBeEmpty();
    await expect(page.locator("body")).not.toHaveText("");
    await expect.poll(async () => (await page.locator("body").innerText()).trim().length, {
      message: `${route} did not leave its loading state`,
      timeout: 15_000,
    }).toBeGreaterThan(10);
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(state.overflow, `${route} horizontal overflow`).toBeLessThanOrEqual(2);
    const fatal = errors.filter((message) => !/favicon|hydration.*extension|downloadable font: download failed|Loading chunk .* failed|^Error @ webpack-internal:.*intercept-console-error\.js/i.test(message));
    expect(fatal, `${route} console errors`).toEqual([]);
    if (["/ru/auth", "/ru/dashboard/trips"].includes(route) && testInfo.project.name.startsWith("chromium")) {
      const accessibility = await new AxeBuilder({ page }).analyze();
      const serious = accessibility.violations.filter((item) => ["critical", "serious"].includes(item.impact));
      expect(serious, `${route} accessibility`).toEqual([]);
    }
  });
}

test("a new visitor loads a page once", async ({ page }) => {
  let loads = 0;
  page.on("request", (request) => {
    // Chromium repeats the very first request itself to add the colour scheme header.
    if (request.isNavigationRequest() && !request.redirectedFrom() && request.frame() === page.mainFrame()) loads += 1;
  });
  await page.goto("/ru/auth", { waitUntil: "domcontentloaded" });
  // The mark is set by the clean-up of old service workers, which used to reload the page.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("vandrouka.sw.generation")).catch(() => null)).not.toBeNull();
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  expect(loads).toBe(1);
});

test("locale routes render", async ({ page }) => {
  for (const locale of ["ru", "en", "be", "zh"]) {
    const response = await page.goto(`/${locale}/auth`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("h1")).toBeVisible();
  }
});

test("app settings locale switch preserves state and the last rapid choice", async ({ page, context }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");

  test.setTimeout(60_000);
  await page.goto("/ru/auth", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Принять", exact: true }).click({ timeout: 2_000 }).catch(() => {});
  await page.getByLabel("Электронная почта", { exact: true }).fill(process.env.QA_ORGANIZER_EMAIL);
  await page.getByLabel("Пароль", { exact: true }).fill(process.env.QA_ORGANIZER_PASSWORD);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await page.waitForURL(/\/ru\/dashboard/, { timeout: 15_000 });
  await page.goto("/ru/dashboard/settings?localization=1#language", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Настройки", exact: true }).first().click();

  const choices = [
    { locale: "be", name: "Беларуская", heading: "Налады" },
    { locale: "en", name: "English", heading: "Preferences" },
    { locale: "zh", name: "中文", heading: "偏好设置" },
  ];

  for (const { locale, name, heading } of choices) {
    await page.getByRole("button", { name: new RegExp(name) }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard/settings\\?localization=1#language$`));
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("h1")).toHaveText(heading);
    expect(await page.evaluate(() => localStorage.getItem("vandrouka.language.preference"))).toBe(locale);
    expect((await context.cookies()).find((cookie) => cookie.name === "vandrouka.language")?.value).toBe(locale);
  }

  await page.getByRole("button", { name: /Беларуская/ }).click();
  await page.getByRole("button", { name: /English/ }).click();
  await page.getByRole("button", { name: /中文/ }).click();
  await expect(page).toHaveURL(/\/zh\/dashboard\/settings\?localization=1#language$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/zh\/dashboard\/settings\?localization=1#language$/);
  expect(await page.evaluate(() => localStorage.getItem("vandrouka.language.preference"))).toBe("zh");

  const secondPage = await context.newPage();
  await secondPage.goto("/dashboard/settings", { waitUntil: "domcontentloaded" });
  await expect(secondPage).toHaveURL(/\/zh\/dashboard\/settings$/);
  await expect(secondPage.locator("html")).toHaveAttribute("lang", "zh");
  await secondPage.close();
});

test("landing locale switch is atomic and persistent", async ({ page, context }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");

  await page.goto("/ru?localization=1#features", { waitUntil: "domcontentloaded" });
  const languageSelect = page.locator("#landing-language");
  await expect(languageSelect).toBeVisible();

  const expectedLogin = {
    be: "Асабісты кабінет",
    en: "Log in",
    zh: "个人中心",
  };

  for (const locale of ["be", "en", "zh"]) {
    // A choice made before the page is interactive is lost, so a visitor would repeat it.
    await expect(async () => {
      await languageSelect.selectOption(locale);
      await expect(page).toHaveURL(new RegExp(`/${locale}\\?localization=1#features$`), { timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("header a").filter({ hasText: expectedLogin[locale] })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("vandrouka.language.preference"))).toBe(locale);
    expect((await context.cookies()).find((cookie) => cookie.name === "vandrouka.language")?.value).toBe(locale);
  }

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#landing-language")).toHaveValue("zh");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");

  const secondPage = await context.newPage();
  await secondPage.goto("/", { waitUntil: "domcontentloaded" });
  await expect(secondPage.locator("html")).toHaveAttribute("lang", "zh");
  await expect(secondPage.locator("#landing-language")).toHaveValue("zh");
  await secondPage.close();
});
