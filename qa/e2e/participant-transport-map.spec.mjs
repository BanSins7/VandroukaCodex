import { test, expect } from "@playwright/test";

const groupTripId = "20000000-0000-4000-8000-000000000002";

async function dismissCookieConsent(page) {
  await page.getByRole("button", { name: "Accept", exact: true }).click({ timeout: 3_000 }).catch(() => {});
}

async function loginAsOrganizer(page) {
  const destination = `/en/dashboard/trip/${groupTripId}/route`;
  await page.goto(`/en/auth?redirect=${encodeURIComponent(destination)}`, { waitUntil: "domcontentloaded" });
  await dismissCookieConsent(page);
  await page.getByLabel("Email", { exact: true }).fill(process.env.QA_ORGANIZER_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(process.env.QA_ORGANIZER_PASSWORD);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/trip/${groupTripId}/route(?:\\?|$)`), { timeout: 40_000 });
  await dismissCookieConsent(page);
}

test("participant transport and map remain readable with independent participant layers", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  test.skip(!testInfo.project.name.startsWith("chromium"), "covered once in Chromium");
  expect(process.env.QA_ORGANIZER_EMAIL).toBeTruthy();
  expect(process.env.QA_ORGANIZER_PASSWORD).toBeTruthy();
  const invalidMapErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Invalid LatLng")) invalidMapErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    if (error.message.includes("Invalid LatLng")) invalidMapErrors.push(error.message);
  });

  await loginAsOrganizer(page);
  await expect(page.getByText("Participant departures", { exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: /QA Organizer A/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /QA Member/ })).toBeVisible();
  await expect(page.getByLabel("Trip arrival point").getByRole("option", { name: "Москва — отправление" })).toHaveCount(0);

  const legend = page.getByLabel("Participant route legend");
  await expect(legend).toBeVisible();
  const memberLayer = legend.getByLabel(/QA Member/);
  await expect(memberLayer).toBeChecked();
  await memberLayer.uncheck();
  await expect(memberLayer).not.toBeChecked();
  await memberLayer.check();

  const textAlternative = page.getByText("Participant routes as text", { exact: true });
  await textAlternative.click();
  await expect(page.getByText(/QA Member.*Moscow, Russia/, { exact: false })).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByText("Participant departures", { exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "List", exact: true })).toHaveAttribute("aria-selected", "true");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "participant route horizontal overflow at 360px").toBeLessThanOrEqual(2);
  expect(invalidMapErrors, "Leaflet rendered inside a hidden mobile map panel").toEqual([]);

  const screenshot = testInfo.outputPath("participant-transport-map-mobile.png");
  await page.screenshot({ path: screenshot });
  await testInfo.attach("participant transport map mobile", { path: screenshot, contentType: "image/png" });
});
