import { test, expect } from "./support.mjs";

const groupTripId = "20000000-0000-4000-8000-000000000002";
const mirStopId = "30000000-0000-4000-8000-000000000002";
const api = process.env.QA_API_URL || "http://127.0.0.1:4100";

/** The member drives from Moscow to the first stop of the trip. */
async function saveMemberPlan(request) {
  const login = await request.post(`${api}/api/auth/login`, {
    data: { email: process.env.QA_MEMBER_EMAIL, password: process.env.QA_MEMBER_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const session = await login.json();
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const url = `${api}/api/trips/${groupTripId}/participant-transport`;
  const snapshot = await (await request.get(url, { headers })).json();
  const member = snapshot.participants.find((participant) => participant.userId === session.user.id);
  const saved = await request.put(`${url}/${member.membershipId}`, {
    headers,
    data: {
      revision: snapshot.plans.find((plan) => plan.membershipId === member.membershipId)?.revision ?? 0,
      originQuery: "Moscow, Russia",
      returnQuery: "Moscow, Russia",
      transitQueries: [],
      destinationStopId: mirStopId,
      outboundAt: "2026-08-10T06:00:00.000Z",
      returnAt: "2026-08-13T18:00:00.000Z",
      mode: "car",
      currency: "BYN",
      confirm: true,
    },
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();
}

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

test("participant transport and map remain readable with independent participant layers", async ({ page, request }, testInfo) => {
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

  await saveMemberPlan(request);
  await loginAsOrganizer(page);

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
  await expect(page.getByRole("tab", { name: "List", exact: true })).toHaveAttribute("aria-selected", "true");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "participant route horizontal overflow at 360px").toBeLessThanOrEqual(2);
  expect(invalidMapErrors, "Leaflet rendered inside a hidden mobile map panel").toEqual([]);

  const screenshot = testInfo.outputPath("participant-transport-map-mobile.png");
  await page.screenshot({ path: screenshot });
  await testInfo.attach("participant transport map mobile", { path: screenshot, contentType: "image/png" });
});
