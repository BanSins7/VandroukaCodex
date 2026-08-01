import { test, expect } from "@playwright/test";

const apiBase = (process.env.QA_API_URL || "http://127.0.0.1:4100").replace(/\/$/, "");

async function login(page) {
  await page.goto("/ru/auth?redirect=%2Fru%2Fonboarding", { waitUntil: "domcontentloaded" });
  await dismissCookieConsent(page);
  await page.getByLabel("Электронная почта", { exact: true }).fill(process.env.QA_ORGANIZER_B_EMAIL);
  await page.getByLabel("Пароль", { exact: true }).fill(process.env.QA_ORGANIZER_B_PASSWORD);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/ru\/(?:register|onboarding)(?:\?|$)/);
  await page.goto("/ru/onboarding", { waitUntil: "domcontentloaded" });
  await dismissCookieConsent(page);
}

async function dismissCookieConsent(page) {
  await page.getByRole("button", { name: "Принять", exact: true }).click({ timeout: 3_000 }).catch(() => {});
}

test("member-safe onboarding completion persists the trip and opens its workspace", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  expect(process.env.QA_ORGANIZER_B_EMAIL).toBeTruthy();
  expect(process.env.QA_ORGANIZER_B_PASSWORD).toBeTruthy();

  const apiLogin = await request.post(`${apiBase}/api/auth/login`, {
    data: { email: process.env.QA_ORGANIZER_B_EMAIL, password: process.env.QA_ORGANIZER_B_PASSWORD },
  });
  expect(apiLogin.status()).toBe(200);
  const { accessToken } = await apiLogin.json();
  let createdTripId = null;

  try {
    await login(page);
    await expect(page.getByRole("heading", { name: "С кем вы путешествуете?" })).toBeVisible();
    await page.getByRole("button", { name: "Соло-поездка", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Хотите, чтобы поездка планировалась с учётом бюджета?" })).toBeVisible();
    await page.getByRole("button", { name: "Далее", exact: true }).click();
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();

    let availableDates = page.locator("button[data-date]:not([disabled])");
    let availableCount = await availableDates.count();
    if (availableCount < 2) {
      await page.getByRole("button", { name: "Следующий месяц", exact: true }).click();
      availableDates = page.locator("button[data-date]:not([disabled])");
      availableCount = await availableDates.count();
    }
    expect(availableCount).toBeGreaterThanOrEqual(2);
    await availableDates.nth(0).click();
    await availableDates.nth(Math.min(3, availableCount - 1)).click();

    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.getByRole("button", { name: "Следующий шаг", exact: true }).click();
    const openPlanner = page.getByRole("button", { name: "Перейти в планировщик", exact: true });
    await expect(openPlanner).toBeVisible({ timeout: 10_000 });
    await openPlanner.click();

    await expect(page).toHaveURL(/\/ru\/dashboard\/trip\/[^/?#]+$/, { timeout: 20_000 });
    await expect(page.getByText("Ошибка сервера. Попробуйте позже или перезапустите backend.", { exact: true })).toHaveCount(0);
    createdTripId = new URL(page.url()).pathname.split("/").filter(Boolean).at(-1);
    expect(createdTripId).toBeTruthy();

    const creation = await request.get(`${apiBase}/api/trips/${createdTripId}/creation`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(creation.status()).toBe(200);
    expect((await creation.json()).onboardingCompleted).toBe(true);
  } finally {
    if (createdTripId) {
      await request.delete(`${apiBase}/api/trips/${createdTripId}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    }
  }
});

test("invite preview exposes only the group summary and executable actions", async ({ page, request }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  const login = await request.post(`${apiBase}/api/auth/login`, {
    data: { email: process.env.QA_ORGANIZER_EMAIL, password: process.env.QA_ORGANIZER_PASSWORD },
  });
  expect(login.status()).toBe(200);
  const { accessToken } = await login.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  let tripId = null;
  let inviteId = null;

  try {
    const created = await request.post(`${apiBase}/api/trips`, {
      headers,
      data: { name: `QA Invite Preview ${Date.now()}`, description: "must stay private" },
    });
    expect(created.status()).toBe(200);
    tripId = (await created.json()).id;

    const invited = await request.post(`${apiBase}/api/trips/${tripId}/invite-link`, { headers, data: {} });
    expect(invited.status()).toBe(201);
    const invite = await invited.json();
    inviteId = invite.id;
    const target = new URL(invite.url);
    await page.goto(`/ru${target.pathname}${target.search}`, { waitUntil: "domcontentloaded" });
    await dismissCookieConsent(page);

    await expect(page.getByRole("heading", { name: "Приглашение в поездку" })).toBeVisible();
    await expect(page.getByText(/QA Invite Preview/)).toBeVisible();
    await expect(page.getByText("must stay private", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Принять приглашение", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Отклонить", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Принять приглашение", exact: true }).click();
    await expect(page).toHaveURL(/\/ru\/auth\?redirect=.*%2Fru%2Fjoin%3Ftoken%3D/);
  } finally {
    if (inviteId && tripId) {
      await request.post(`${apiBase}/api/trips/${tripId}/invites/${inviteId}/revoke`, { headers, data: {} });
    }
    if (tripId) await request.delete(`${apiBase}/api/trips/${tripId}`, { headers });
  }
});
