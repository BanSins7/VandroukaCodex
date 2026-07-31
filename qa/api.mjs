import { QaReport, assert, assertQaIdentity, baseUrl, bearer, request, runId } from "./lib.mjs";

const report = new QaReport("api");
const credentials = ["ORGANIZER", "MEMBER", "OUTSIDER"].map((role) => ({
  role,
  email: process.env[`QA_${role}_EMAIL`],
  password: process.env[`QA_${role}_PASSWORD`],
}));
const hasCredentials = credentials.every((item) => item.email && item.password);
let createdTripId = null;
let createdTaskId = null;
let createdExpenseId = null;
let createdBookingId = null;
let createdMessageId = null;

await report.check("health", async () => {
  const { response, body } = await request("/api/health");
  assert(response.status === 200 && body?.ok === true, `health ${response.status}`);
});
await report.check("unknown API returns JSON 404", async () => {
  const { response, body } = await request(`/api/qa-missing-${Date.now()}`);
  assert(response.status === 404 && body?.error, `unknown API ${response.status}`);
});
await report.check("protected auth endpoint rejects anonymous", async () => {
  const { response } = await request("/api/auth/me");
  assert(response.status === 401, `/auth/me ${response.status}`);
});
await report.check("invalid login rejected", async () => {
  const { response } = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "invalid", password: "x" }) });
  assert(response.status === 400, `invalid login ${response.status}`);
});
await report.check("catalog unfiltered", async () => {
  const { response, body } = await request("/api/locations/catalog?limit=12&page=1");
  const items = Array.isArray(body) ? body : body?.items;
  assert(response.status === 200 && Array.isArray(items) && items.length > 0, `catalog ${response.status}`);
  assert(items.every((item) => Number.isFinite(item.coordinates?.[0]) && Number.isFinite(item.coordinates?.[1])), "catalog invalid coordinates");
  return { count: items.length };
});
await report.check("news list", async () => {
  const { response, body } = await request("/api/news");
  assert(response.status === 200 && Array.isArray(body), `news ${response.status}`);
});
await report.check("security headers", async () => {
  const response = await fetch(`${baseUrl}/ru/auth`, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
  const missing = ["strict-transport-security", "x-content-type-options", "content-security-policy", "referrer-policy"].filter((name) => !response.headers.get(name));
  assert(missing.length === 0, `missing headers: ${missing.join(", ")}`);
});
await report.check("tampered bearer token rejected", async () => {
  const { response } = await request("/api/auth/me", { headers: bearer("not.a.valid.jwt") });
  assert(response.status === 401, `tampered token ${response.status}`);
});
await report.check("anonymous upload rejected", async () => {
  const { response } = await request("/api/uploads/avatar", { method: "POST" });
  assert(response.status === 401, `anonymous upload ${response.status}`);
});
await report.check("RAG service endpoint rejects missing token", async () => {
  const { response } = await request("/api/rag/context", { method: "POST", body: JSON.stringify({ query: "Minsk" }) });
  assert([401, 403].includes(response.status), `RAG auth ${response.status}`);
});
await report.check("untrusted CORS origin is not reflected", async () => {
  const { response } = await request("/api/health", { headers: { Origin: "https://qa-release-evil.invalid" } });
  assert(response.headers.get("access-control-allow-origin") !== "https://qa-release-evil.invalid", "untrusted origin reflected");
});
await report.check("forged OAuth exchange is rejected", async () => {
  const { response } = await request("/api/auth/oauth", {
    method: "POST",
    body: JSON.stringify({
      provider: "google",
      providerId: "forged-provider-id",
      email: "victim@example.com",
      name: "Forged User",
    }),
  });
  assert(response.status === 401, `forged OAuth ${response.status}`);
});

if (!hasCredentials) {
  await report.check("authenticated production suite", () => { throw new Error("Set QA_ORGANIZER/MEMBER/OUTSIDER_EMAIL and *_PASSWORD"); }, { optional: true });
} else {
  for (const item of credentials) assertQaIdentity(item.email);
  const sessions = {};
  for (const item of credentials) {
    await report.check(`${item.role.toLowerCase()} login`, async () => {
      let result = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: item.email, password: item.password }) });
      if (result.response.status === 401 && process.env.QA_PROVISION === "1") {
        result = await request("/api/auth/register", { method: "POST", body: JSON.stringify({ email: item.email, password: item.password, name: `${runId}-${item.role.toLowerCase()}` }) });
      }
      assert(result.response.status === 200 && result.body?.accessToken, `${item.role} login ${result.response.status}`);
      sessions[item.role] = result.body;
    });
  }
  await report.check("refresh token rotates and cannot be reused", async () => {
    const oldRefreshToken = sessions.ORGANIZER.refreshToken;
    assert(oldRefreshToken, "login omitted refresh token");
    const rotated = await request("/api/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken: oldRefreshToken }) });
    assert(rotated.response.status === 200 && rotated.body?.accessToken && rotated.body?.refreshToken, `refresh ${rotated.response.status}`);
    const replay = await request("/api/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken: oldRefreshToken }) });
    assert(replay.response.status === 401, `refresh replay ${replay.response.status}`);
    sessions.ORGANIZER = { ...sessions.ORGANIZER, ...rotated.body };
  });
  await report.check("concurrent refresh permits exactly one winner", async () => {
    const token = sessions.OUTSIDER.refreshToken;
    const attempts = await Promise.all([
      request("/api/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken: token }) }),
      request("/api/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken: token }) }),
    ]);
    const winners = attempts.filter(({ response }) => response.status === 200);
    const rejected = attempts.filter(({ response }) => response.status === 401);
    assert(winners.length === 1 && rejected.length === 1, `refresh race statuses ${attempts.map(({ response }) => response.status).join(",")}`);
    sessions.OUTSIDER = { ...sessions.OUTSIDER, ...winners[0].body };
  });
  await report.check("create isolated trip", async () => {
    const { response, body } = await request("/api/trips", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ name: runId, description: "Automated release QA" }) });
    assert(response.status === 200 && body?.id, `create trip ${response.status}`);
    createdTripId = body.id;
  });
  await report.check("outsider cannot read trip", async () => {
    const { response } = await request(`/api/trips/${createdTripId}`, { headers: bearer(sessions.OUTSIDER.accessToken) });
    assert(response.status === 404, `outsider read ${response.status}`);
  });
  await report.check("member joins invite-bearing trip id", async () => {
    const { response, body } = await request("/api/trips/join-by-trip", { method: "POST", headers: bearer(sessions.MEMBER.accessToken), body: JSON.stringify({ tripId: createdTripId }) });
    assert(response.status === 200 && body?.ok, `join ${response.status}`);
  });
  for (const section of ["workspace", "creation", "messages", "route", "budget", "calendar", "bookings", "locations", "tasks"]) {
    await report.check(`trip ${section} loads`, async () => {
      const { response } = await request(`/api/trips/${createdTripId}/${section}`, { headers: bearer(sessions.ORGANIZER.accessToken) });
      assert(response.status === 200, `${section} ${response.status}`);
    });
  }
  await report.check("budget zero persists", async () => {
    const { response } = await request(`/api/trips/${createdTripId}/budget`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ totalBudget: 0, currency: "BYN" }) });
    assert(response.status === 200, `budget ${response.status}`);
  });
  await report.check("budget accepts totals above the former 5000 BYN cap", async () => {
    const { response } = await request(`/api/trips/${createdTripId}/budget`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ totalBudget: 5001, currency: "BYN" }) });
    assert(response.status === 200, `expanded budget ${response.status}`);
  });
  await report.check("budget rejects totals above the supported ceiling", async () => {
    const { response } = await request(`/api/trips/${createdTripId}/budget`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ totalBudget: 1000001, currency: "BYN" }) });
    assert(response.status === 400, `oversized budget ${response.status}`);
  });
  await report.check("route rejects null-island coordinates", async () => {
    const { response } = await request(`/api/trips/${createdTripId}/route`, {
      method: "PUT",
      headers: bearer(sessions.ORGANIZER.accessToken),
      body: JSON.stringify({ stops: [{ id: "invalid-origin", day: 1, time: "09:00", name: "Invalid", coordinates: [0, 0] }], legs: [] }),
    });
    assert(response.status === 400, `null-island route ${response.status}`);
  });
  await report.check("task create/update/delete", async () => {
    const created = await request(`/api/trips/${createdTripId}/tasks`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ title: `${runId} task` }) });
    assert(created.response.status === 200 && created.body?.id, `task create ${created.response.status}`);
    createdTaskId = created.body.id;
    const updated = await request(`/api/trips/${createdTripId}/tasks/${createdTaskId}`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ completed: true }) });
    assert(updated.response.status === 200 && updated.body?.completed === true, `task update ${updated.response.status}`);
    const removed = await request(`/api/trips/${createdTripId}/tasks/${createdTaskId}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(removed.response.status === 204, `task delete ${removed.response.status}`);
    createdTaskId = null;
  });
  await report.check("expense create/update/delete", async () => {
    const created = await request(`/api/trips/${createdTripId}/budget/expenses`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ title: `${runId} expense`, amount: 12.34, currency: "BYN", categoryId: "other" }) });
    assert(created.response.status === 201 && created.body?.id, `expense create ${created.response.status}`);
    createdExpenseId = created.body.id;
    const updated = await request(`/api/trips/${createdTripId}/budget/expenses/${createdExpenseId}`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ amount: 15 }) });
    assert(updated.response.status === 200, `expense update ${updated.response.status}`);
    const removed = await request(`/api/trips/${createdTripId}/budget/expenses/${createdExpenseId}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(removed.response.status === 204, `expense delete ${removed.response.status}`);
    createdExpenseId = null;
  });
  await report.check("booking create/update/delete", async () => {
    const created = await request(`/api/trips/${createdTripId}/bookings`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ type: "other", category: "qa", title: `${runId} booking`, amount: 1, currency: "BYN" }) });
    assert(created.response.status === 201 && created.body?.id, `booking create ${created.response.status}`);
    createdBookingId = created.body.id;
    const updated = await request(`/api/trips/${createdTripId}/bookings/${createdBookingId}`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ status: "cancelled" }) });
    assert(updated.response.status === 200, `booking update ${updated.response.status}`);
    const removed = await request(`/api/trips/${createdTripId}/bookings/${createdBookingId}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(removed.response.status === 204, `booking delete ${removed.response.status}`);
    createdBookingId = null;
  });
  await report.check("chat persists", async () => {
    const { response, body } = await request(`/api/trips/${createdTripId}/messages`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ text: `${runId} chat`, type: "user" }) });
    assert([200, 201].includes(response.status) && body?.id, `chat ${response.status}`);
    createdMessageId = body.id;
  });
  await report.check("message owner edit/reaction/delete", async () => {
    const edited = await request(`/api/trips/${createdTripId}/messages/${createdMessageId}`, { method: "PATCH", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ text: `${runId} edited` }) });
    assert(edited.response.status === 200, `message edit ${edited.response.status}`);
    const reaction = await request(`/api/trips/${createdTripId}/messages/${createdMessageId}/reactions`, { method: "PATCH", headers: bearer(sessions.MEMBER.accessToken), body: JSON.stringify({ emoji: "ok" }) });
    assert(reaction.response.status === 200, `message reaction ${reaction.response.status}`);
    const removed = await request(`/api/trips/${createdTripId}/messages/${createdMessageId}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    assert([200, 204].includes(removed.response.status), `message delete ${removed.response.status}`);
    createdMessageId = null;
  });
  await report.check("cleanup isolated trip", async () => {
    assert(String(runId).startsWith("qa-release-"), "unsafe cleanup prefix");
    const { response } = await request(`/api/trips/${createdTripId}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    assert([200, 204].includes(response.status), `cleanup ${response.status}`);
    createdTripId = null;
  });
  await report.check("logout revokes refresh token", async () => {
    const refreshToken = sessions.MEMBER.refreshToken;
    const loggedOut = await request("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
    assert(loggedOut.response.status === 204, `logout ${loggedOut.response.status}`);
    const replay = await request("/api/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
    assert(replay.response.status === 401, `logged-out refresh replay ${replay.response.status}`);
  });
}

const output = await report.save();
if (createdTripId) console.error(`Manual cleanup required for QA trip ${createdTripId}`);
if (output.results.some((item) => item.status === "failed")) process.exitCode = 1;
if (process.env.QA_REQUIRE_AUTH === "1" && output.results.some((item) => item.status === "skipped")) process.exitCode = 2;
