import { test, expect } from "./support.mjs";

const viewports = [
  { name: "320", width: 320, height: 720 },
  { name: "360", width: 360, height: 800 },
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1024", width: 1024, height: 768 },
  { name: "1440", width: 1440, height: 900 },
  { name: "1920", width: 1920, height: 1080 },
];

const publicRoutes = [
  "/ru/",
  "/ru/catalog",
  "/ru/events",
  "/ru/about",
  "/ru/tariffs",
  "/ru/blog",
  "/ru/faq",
  "/ru/contacts",
  "/ru/planner",
  "/ru/auth",
  "/ru/register",
  "/ru/payment-info",
  "/admin",
];

const accountRoutes = [
  "/ru/dashboard",
  "/ru/dashboard/trips",
  "/ru/dashboard/groups",
  "/ru/dashboard/planner",
  "/ru/dashboard/estimates",
  "/ru/dashboard/chat",
  "/ru/dashboard/settings",
  "/ru/dashboard/profile",
  "/ru/dashboard/profile/billing",
];

const tripSections = ["", "/route", "/assistant", "/locations", "/budget", "/calendar", "/settings", "/group"];

function ignoreConsoleError(message) {
  return /favicon|hydration.*extension|downloadable font: download failed|Loading chunk .* failed|intercept-console-error\.js/i.test(message);
}

async function dismissCookieConsent(page) {
  await page.getByRole("button", { name: "Принять", exact: true }).click({ timeout: 1_500 }).catch(() => {});
}

async function loginIfConfigured(page) {
  const email = process.env.QA_ORGANIZER_EMAIL;
  const password = process.env.QA_ORGANIZER_PASSWORD;
  if (!email || !password) return false;
  await page.goto("/ru/auth", { waitUntil: "domcontentloaded" });
  await dismissCookieConsent(page);
  await page.getByLabel("Электронная почта", { exact: true }).fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await page.waitForURL(/\/ru\/(?:dashboard|register|onboarding)/, { timeout: 15_000 });
  return true;
}

async function assertResponsivePage(page, route, viewportName) {
  const errors = [];
  const onConsole = (message) => {
    if (message.type() !== "error" || ignoreConsoleError(message.text())) return;
    // The browser reports every 4xx answer. A page without a CMS version answers
    // 404 and shows its built-in text.
    const { url } = message.location();
    if (/404/.test(message.text()) && url.includes("/api/cms/pages/")) return;
    errors.push(message.text());
  };
  const onPageError = (error) => errors.push(error.message);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  try {
    const response = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 25_000 });
    expect(response?.status() ?? 200, `${viewportName}px ${route} HTTP status`).toBeLessThan(400);
    await dismissCookieConsent(page);
    await expect(page.locator("body"), `${viewportName}px ${route} body`).not.toBeEmpty();
    await expect.poll(async () => (await page.locator("body").innerText()).trim().length, {
      message: `${viewportName}px ${route} stayed empty/loading`,
      timeout: 12_000,
    }).toBeGreaterThan(5);

    const layout = await page.evaluate(() => {
      const root = document.documentElement;
      const body = document.body;
      const overflow = Math.max(root.scrollWidth - root.clientWidth, body.scrollWidth - root.clientWidth);
      const offenders = [...document.querySelectorAll("body *")]
        .filter((element) => {
          const style = getComputedStyle(element);
          if (style.display === "none" || style.visibility === "hidden") return false;
          if (style.position === "fixed" && style.transform !== "none") return false;
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && (rect.right > window.innerWidth + 3 || rect.left < -3);
        })
        .slice(0, 8)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return `${element.tagName.toLowerCase()}.${String(element.className || "").split(" ").slice(0, 2).join(".")} [${Math.round(rect.left)}..${Math.round(rect.right)}]`;
        });
      return { overflow, offenders };
    });

    // Requests that the next page would cut off belong to this page.
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    expect(layout.overflow, `${viewportName}px ${route} horizontal overflow; ${layout.offenders.join(" | ")}`).toBeLessThanOrEqual(3);
    expect(errors, `${viewportName}px ${route} console/page errors`).toEqual([]);
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
  }
}

for (const viewport of viewports) {
  test(`TZ responsive ${viewport.name}px — public screens`, async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    test.skip(!testInfo.project.name.startsWith("chromium"), "responsive matrix is intentionally run once in Chromium");
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of publicRoutes) await assertResponsivePage(page, route, viewport.name);
  });

  test(`TZ responsive ${viewport.name}px — personal account`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    test.skip(!testInfo.project.name.startsWith("chromium"), "responsive matrix is intentionally run once in Chromium");
    test.skip(!process.env.QA_ORGANIZER_EMAIL || !process.env.QA_ORGANIZER_PASSWORD, "set QA_ORGANIZER_EMAIL and QA_ORGANIZER_PASSWORD to cover authenticated screens");
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const authenticated = await loginIfConfigured(page);
    expect(authenticated).toBe(true);
    for (const route of accountRoutes) await assertResponsivePage(page, route, viewport.name);

    const tripId = process.env.QA_RESPONSIVE_TRIP_ID;
    if (tripId) {
      for (const suffix of tripSections) {
        await assertResponsivePage(page, `/ru/dashboard/trip/${tripId}${suffix}`, viewport.name);
      }
    }
  });
}

test("TZ mobile navigation is not wider than 320px viewport", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ru/dashboard", { waitUntil: "domcontentloaded" });
  await dismissCookieConsent(page);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(323);
});

test("TZ responsive — marketing landing at 320/390/768", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  for (const viewport of viewports.filter((item) => [320, 390, 768].includes(item.width))) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of ["/ru", "/ru/events"]) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(response?.status() ?? 200).toBeLessThan(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${viewport.width}px landing ${route} horizontal overflow`).toBeLessThanOrEqual(3);
    }
  }
});

