import { QaReport, assert, assertQaIdentity, baseUrl, bearer, request, runId } from "./lib.mjs";
import { randomUUID } from "node:crypto";

const report = new QaReport("api");
const credentials = ["ORGANIZER", "ORGANIZER_B", "MEMBER", "OUTSIDER", "CURATOR"].map((role) => ({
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
let guestImportedTripId = null;
let guestDraftToken = null;
let expiredGuestDraftToken = null;
let memberInviteToken = null;
const guestDraftId = randomUUID();
const guestPoiIds = [
  "qa-poi-mir-culture",
  "qa-poi-naliboki-nature",
  "qa-poi-brest-entertainment",
  "qa-poi-minsk-food",
  "qa-poi-vitebsk-culture",
];
const groupTripId = "20000000-0000-4000-8000-000000000002";
const mirStopId = "30000000-0000-4000-8000-000000000002";
const guestInput = {
  draftId: guestDraftId,
  departure: { label: "Moscow, Russia", country: "Russia", city: "Moscow" },
  destination: "belarus",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  travelers: 2,
  budget: 1000,
  interests: ["culture", "nature"],
  poiIds: [guestPoiIds[0]],
  locale: "en",
};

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
  assert(body?.limit <= 48 && body?.pricePolicy?.unknown === "include", "catalog page/unknown-price policy missing");
  return { count: items.length };
});
await report.check("catalog admin mutation rejects anonymous users", async () => {
  const response = await fetch(`${baseUrl}/api/admin/content/catalog/qa-poi-mir-culture`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentStatus: "published" }),
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  assert([401, 403].includes(response.status), `anonymous catalog admin ${response.status}`);
});
await report.check("catalog normalized and legacy categories return all four groups", async () => {
  for (const category of ["culture", "food", "nature", "entertainment"]) {
    const { response, body } = await request(`/api/locations/catalog?category=${category}&limit=48&page=1`);
    assert(response.status === 200 && body?.items?.length > 0, `${category} catalog ${response.status}`);
    assert(body.items.every((item) => item.category === category), `${category} returned a different normalized group`);
  }
});
await report.check("catalog city, price and stable-order filters", async () => {
  const city = await request(`/api/locations/catalog?city=${encodeURIComponent("Минск")}&limit=48`);
  assert(city.response.status === 200 && city.body?.items?.length > 0, `city filter ${city.response.status}`);
  assert(city.body.items.every((item) => item.city === "Минск"), "city filter leaked another city");

  const unknown = await request("/api/locations/catalog?unknownPrice=only&limit=48");
  assert(unknown.response.status === 200 && unknown.body?.pricePolicy?.unknown === "only", `unknown price ${unknown.response.status}`);
  assert(unknown.body.items.length > 0 && unknown.body.items.every((item) => item.entryFee == null), "unknown-only returned a verified price");

  const bounded = await request("/api/locations/catalog?minPrice=0&maxPrice=10&unknownPrice=exclude&limit=48");
  assert(bounded.response.status === 200 && bounded.body?.items?.length > 0, `bounded price ${bounded.response.status}`);
  assert(bounded.body.items.every((item) => item.entryFee != null && item.entryFee >= 0 && item.entryFee <= 10), "price range returned unknown/out-of-range fee");

  const invalid = await request("/api/locations/catalog?minPrice=20&maxPrice=10");
  assert(invalid.response.status === 400 && invalid.body?.error === "CATALOG_INVALID_PRICE_FILTER", `invalid price ${invalid.response.status}`);

  const first = await request("/api/locations/catalog?limit=48&page=1");
  const second = await request("/api/locations/catalog?limit=48&page=1");
  assert(JSON.stringify(first.body?.items?.map((item) => item.id)) === JSON.stringify(second.body?.items?.map((item) => item.id)), "catalog order is unstable");
});
await report.check("catalog public visibility and metadata provenance", async () => {
  for (const hiddenQuery of ["QA Draft hidden", "QA Foreign attraction"]) {
    const hidden = await request(`/api/locations/catalog?q=${encodeURIComponent(hiddenQuery)}`);
    assert(hidden.response.status === 200 && hidden.body?.items?.length === 0, `unpublished catalog leak: ${hiddenQuery}`);
  }

  const unrated = await request(`/api/locations/catalog?q=${encodeURIComponent("QA Belarusian cafe")}`);
  assert(unrated.response.status === 200 && unrated.body?.items?.length === 1, `provenance fixture ${unrated.response.status}`);
  const unratedPlace = unrated.body.items[0];
  assert(typeof unratedPlace.rating === "number" && !unratedPlace.ratingMeta?.sourceUrl && !unratedPlace.ratingMeta?.count, "editorial rating is hidden or claims a source it does not have");
  assert(unrated.body.items[0].image === "" && !unrated.body.items[0].photo, "unlicensed catalog photo leaked");

  const licensed = await request("/api/locations/catalog?ids=qa-poi-mir-culture");
  const place = licensed.body?.items?.[0];
  assert(licensed.response.status === 200 && place?.image?.endsWith("/photo.webp"), `licensed photo ${licensed.response.status}`);
  assert(place.photo?.attribution === "QA Photographer" && place.photo?.license === "cc-by-4.0" && place.photo?.sourceUrl === "https://example.test/mir-source", "licensed photo provenance missing");

  const unlicensedPhoto = await request("/api/locations/catalog/qa-poi-naliboki-nature/photo.webp");
  assert(unlicensedPhoto.response.status === 404, `unlicensed photo endpoint ${unlicensedPhoto.response.status}`);
  const licensedPhoto = await request("/api/locations/catalog/qa-poi-mir-culture/photo.webp");
  assert(licensedPhoto.response.status === 200 && licensedPhoto.response.headers.get("content-type")?.startsWith("image/webp"), `licensed photo endpoint ${licensedPhoto.response.status}`);
});
await report.check("catalog preserves non-canonical fixture row", async () => {
  const { response, body } = await request(`/api/locations/catalog?q=${encodeURIComponent("QA Existing preserved place")}`);
  assert(response.status === 200 && body?.items?.some((item) => item.id === "qa-poi-existing-preserved"), `preservation sentinel ${response.status}`);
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

await report.check("guest planner catalog is bounded and public-safe", async () => {
  const { response, body } = await request("/api/guest-planner/catalog?destination=belarus&limit=24&page=1&locale=en");
  assert(response.status === 200 && Array.isArray(body?.items) && body.items.length > 0 && body.items.length <= 24, `guest catalog ${response.status}`);
  const allowed = new Set(["id", "name", "names", "description", "category", "rating", "duration", "coordinates", "city", "region", "entryFee", "priceDetails", "isFree", "image"]);
  assert(body.items.every((item) => Object.keys(item).every((key) => allowed.has(key))), "guest catalog exposed internal fields");
  assert(body.items.every((item) => item.coordinates[0] >= 51.2 && item.coordinates[0] <= 56.2 && item.coordinates[1] >= 23.1 && item.coordinates[1] <= 32.9), "guest catalog exposed foreign POI");
});
await report.check("guest planner builds one and five POI previews", async () => {
  const one = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify(guestInput) });
  assert(one.response.status === 200 && one.body?.plan?.places?.length === 1, `one POI preview ${one.response.status}`);
  const five = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, poiIds: guestPoiIds }) });
  assert(five.response.status === 200 && five.body?.plan?.places?.length === 5 && five.body?.draft?.token, `five POI preview ${five.response.status}`);
  guestDraftToken = five.body.draft.token;
});
await report.check("guest planner rejects sixth POI and invalid trip fields", async () => {
  const sixth = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, poiIds: [...guestPoiIds, "qa-poi-gomel-nature"] }) });
  assert(sixth.response.status === 400, `sixth POI ${sixth.response.status}`);
  for (const patch of [
    { travelers: 0 }, { travelers: 9 }, { budget: -1 }, { budget: 1_000_001 },
    { startDate: "2026-08-13", endDate: "2026-08-12" },
  ]) {
    const result = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, ...patch }) });
    assert(result.response.status === 400, `invalid guest fields ${JSON.stringify(patch)} -> ${result.response.status}`);
  }
});
await report.check("guest planner accepts foreign departure and hides rejected foreign tourist POI", async () => {
  const accepted = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify(guestInput) });
  const departure = accepted.body?.plan?.departure;
  const outsideBelarus = departure && (departure.lat < 51.2 || departure.lat > 56.2 || departure.lng < 23.1 || departure.lng > 32.9);
  assert(accepted.response.status === 200 && outsideBelarus, `foreign departure ${accepted.response.status}`);
  const rejected = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, poiIds: ["qa-poi-foreign-rejected"] }) });
  assert(
    rejected.response.status === 404 && rejected.body?.error === "GUEST_PLANNER_POI_NOT_FOUND",
    `foreign POI ${rejected.response.status}`
  );
});
await report.check("guest planner preserves zero budget", async () => {
  const free = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, budget: 0, poiIds: ["qa-poi-mir-culture"] }) });
  assert(free.response.status === 200 && free.body?.plan?.budget === 0 && free.body?.plan?.route?.suggestedMode === "walk", `zero budget ${free.response.status}`);
  const paid = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, budget: 0, poiIds: ["qa-poi-brest-entertainment"] }) });
  assert(paid.response.status === 400 && paid.body?.error === "GUEST_PLANNER_ZERO_BUDGET_PAID_POI", `paid zero budget ${paid.response.status}`);
});
await report.check("guest planner provider timeout is honest degraded state", async () => {
  const { response, body } = await request("/api/guest-planner/preview", { method: "POST", headers: { "x-qa-routing-mode": "timeout" }, body: JSON.stringify(guestInput) });
  assert(response.status === 200 && body?.plan?.route?.status === "degraded" && body.plan.route.geometry === null && body.plan.route.distanceMeters === null, `degraded preview ${response.status}`);
});
await report.check("guest planner rejects oversized query and payload", async () => {
  const query = await request(`/api/guest-planner/catalog?q=${"x".repeat(81)}`);
  assert(query.response.status === 400, `oversized query ${query.response.status}`);
  const payload = await request("/api/guest-planner/preview", { method: "POST", body: JSON.stringify({ ...guestInput, padding: "x".repeat(40_000) }) });
  assert(payload.response.status === 413 && payload.body?.error === "GUEST_PLANNER_PAYLOAD_TOO_LARGE", `oversized payload ${payload.response.status}`);
});
await report.check("guest planner public rate limit", async () => {
  const attempts = [];
  for (let index = 0; index < 21; index += 1) {
    attempts.push(request("/api/guest-planner/preview", { method: "POST", headers: { "x-forwarded-for": "198.51.100.44", "x-qa-routing-mode": "timeout" }, body: JSON.stringify({ ...guestInput, draftId: randomUUID() }) }));
  }
  const results = await Promise.all(attempts);
  assert(results.some(({ response }) => response.status === 429), `rate statuses ${results.map(({ response }) => response.status).join(",")}`);
});
await report.check("guest planner expired draft fixture", async () => {
  const { response, body } = await request("/api/guest-planner/preview", { method: "POST", headers: { "x-qa-draft-mode": "expired", "x-forwarded-for": "198.51.100.45" }, body: JSON.stringify({ ...guestInput, draftId: randomUUID() }) });
  assert(response.status === 200 && body?.draft?.token, `expired fixture ${response.status}`);
  expiredGuestDraftToken = body.draft.token;
});
await report.check("guest planner import rejects anonymous", async () => {
  const { response } = await request("/api/guest-planner/import", { method: "POST", body: JSON.stringify({ token: guestDraftToken, confirm: true }) });
  assert(response.status === 401, `anonymous guest import ${response.status}`);
});

if (!hasCredentials) {
  await report.check("authenticated production suite", () => { throw new Error("Set QA_ORGANIZER/MEMBER/OUTSIDER/CURATOR_EMAIL and *_PASSWORD"); }, { optional: true });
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
  await report.check("curator lists only assigned trips and reads allowed summaries", async () => {
    const listed = await request("/api/trips", { headers: bearer(sessions.CURATOR.accessToken) });
    assert(listed.response.status === 200 && Array.isArray(listed.body), `curator list ${listed.response.status}`);
    assert(listed.body.length === 1 && listed.body[0]?.name === "QA Group Trip", `curator scope ${listed.body?.map?.((trip) => trip.name).join(",")}`);
    const tripId = listed.body[0].id;
    for (const section of ["messages", "route", "calendar", "budget"]) {
      const result = await request(`/api/trips/${tripId}/${section}`, { headers: bearer(sessions.CURATOR.accessToken) });
      assert(result.response.status === 200, `curator ${section} read ${result.response.status}`);
    }
    const otherTrip = await request("/api/trips/20000000-0000-4000-8000-000000000001", { headers: bearer(sessions.CURATOR.accessToken) });
    assert(otherTrip.response.status === 404, `curator read unassigned trip ${otherTrip.response.status}`);
  });
  await report.check("curator can advise in chat but cannot mutate planning or invitations", async () => {
    const trips = await request("/api/trips", { headers: bearer(sessions.CURATOR.accessToken) });
    const tripId = trips.body[0].id;
    const advised = await request(`/api/trips/${tripId}/messages`, {
      method: "POST",
      headers: bearer(sessions.CURATOR.accessToken),
      body: JSON.stringify({ text: `${runId} curator advice`, type: "user" }),
    });
    const invite = await request(`/api/trips/${tripId}/invite-link`, { method: "POST", headers: bearer(sessions.CURATOR.accessToken), body: "{}" });
    const route = await request(`/api/trips/${tripId}/route`, { method: "PUT", headers: bearer(sessions.CURATOR.accessToken), body: JSON.stringify({ stops: [], legs: [] }) });
    const budget = await request(`/api/trips/${tripId}/budget`, { method: "PATCH", headers: bearer(sessions.CURATOR.accessToken), body: JSON.stringify({ totalBudget: 1, currency: "BYN" }) });
    const removed = await request(`/api/trips/${tripId}/messages/${advised.body.id}`, { method: "DELETE", headers: bearer(sessions.CURATOR.accessToken) });
    assert([200, 201].includes(advised.response.status), `curator advice ${advised.response.status}`);
    assert(advised.body?.author_role === "curator", `curator attribution ${advised.body?.author_role ?? "missing"}`);
    assert(invite.response.status === 403 && route.response.status === 403 && budget.response.status === 403, `curator mutation ${invite.response.status}/${route.response.status}/${budget.response.status}`);
    assert([200, 204].includes(removed.response.status), `curator advice cleanup ${removed.response.status}`);
  });
  await report.check("participant transport is role-scoped and saves verified provider evidence", async () => {
    const organizerView = await request(`/api/trips/${groupTripId}/participant-transport`, { headers: bearer(sessions.ORGANIZER.accessToken) });
    const memberView = await request(`/api/trips/${groupTripId}/participant-transport`, { headers: bearer(sessions.MEMBER.accessToken) });
    const curatorView = await request(`/api/trips/${groupTripId}/participant-transport`, { headers: bearer(sessions.CURATOR.accessToken) });
    const outsiderView = await request(`/api/trips/${groupTripId}/participant-transport`, { headers: bearer(sessions.OUTSIDER.accessToken) });
    assert(organizerView.response.status === 200 && memberView.response.status === 200 && curatorView.response.status === 200, `participant reads ${organizerView.response.status}/${memberView.response.status}/${curatorView.response.status}`);
    assert(outsiderView.response.status === 404, `outsider participant read ${outsiderView.response.status}`);

    const member = memberView.body?.participants?.find((participant) => participant.userId === sessions.MEMBER.user.id);
    const previous = memberView.body?.plans?.find((plan) => plan.membershipId === member?.membershipId);
    assert(member?.membershipId, "member participant membership missing");
    const saved = await request(`/api/trips/${groupTripId}/participant-transport/${member.membershipId}`, {
      method: "PUT",
      headers: bearer(sessions.MEMBER.accessToken),
      body: JSON.stringify({
        revision: previous?.revision ?? 0,
        originQuery: "Moscow, Russia",
        returnQuery: "Moscow, Russia",
        transitQueries: [],
        destinationStopId: mirStopId,
        outboundAt: "2026-08-10T06:00:00.000Z",
        returnAt: "2026-08-13T18:00:00.000Z",
        mode: "car",
        currency: "BYN",
        confirm: true,
      }),
    });
    const plan = saved.body?.plan;
    assert(saved.response.status === 200 && plan?.status === "confirmed", `participant save ${saved.response.status}/${plan?.status}`);
    assert(plan.origin?.source === "nominatim" && plan.destination?.countryCode === "BY", "participant places are not deterministically verified");
    assert(plan.estimatedCost == null && saved.body?.snapshot?.costs?.find((cost) => cost.membershipId === member.membershipId)?.amount == null, "participant transport invented a cost");
    assert(plan.providerSource === "local-road-model" && plan.providerFetchedAt, `participant estimate source ${plan.providerSource}/${plan.providerFetchedAt}`);
    assert(plan.legs?.length === 2 && plan.legs.every((leg) => leg.status === "ready" && leg.geometrySource === "osrm"), "participant OSRM geometry missing");
    const actionKinds = plan.legs.flatMap((leg) => leg.actions ?? []).map((action) => action.kind);
    assert(actionKinds.includes("route") && actionKinds.includes("fuel") && !actionKinds.includes("booking"), "participant actions violate route/fuel contract");
  });
  await report.check("participant transport enforces ownership and optimistic revision", async () => {
    const snapshot = await request(`/api/trips/${groupTripId}/participant-transport`, { headers: bearer(sessions.MEMBER.accessToken) });
    const member = snapshot.body.participants.find((participant) => participant.userId === sessions.MEMBER.user.id);
    const organizer = snapshot.body.participants.find((participant) => participant.userId === sessions.ORGANIZER.user.id);
    const current = snapshot.body.plans.find((plan) => plan.membershipId === member.membershipId);
    const payload = {
      revision: current.revision,
      originQuery: "Moscow, Russia",
      returnQuery: "Moscow, Russia",
      transitQueries: [],
      destinationStopId: mirStopId,
      outboundAt: "2026-08-10T06:00:00.000Z",
      returnAt: "2026-08-13T18:00:00.000Z",
      mode: "car",
      currency: "BYN",
      confirm: false,
    };
    const forbiddenMember = await request(`/api/trips/${groupTripId}/participant-transport/${organizer.membershipId}`, { method: "PUT", headers: bearer(sessions.MEMBER.accessToken), body: JSON.stringify({ ...payload, revision: 0 }) });
    const forbiddenCurator = await request(`/api/trips/${groupTripId}/participant-transport/${member.membershipId}`, { method: "PUT", headers: bearer(sessions.CURATOR.accessToken), body: JSON.stringify(payload) });
    assert(forbiddenMember.response.status === 403 && forbiddenCurator.response.status === 403, `participant ownership ${forbiddenMember.response.status}/${forbiddenCurator.response.status}`);

    const raced = await Promise.all([
      request(`/api/trips/${groupTripId}/participant-transport/${member.membershipId}`, { method: "PUT", headers: bearer(sessions.MEMBER.accessToken), body: JSON.stringify(payload) }),
      request(`/api/trips/${groupTripId}/participant-transport/${member.membershipId}`, { method: "PUT", headers: bearer(sessions.MEMBER.accessToken), body: JSON.stringify(payload) }),
    ]);
    const statuses = raced.map(({ response }) => response.status).sort((a, b) => a - b);
    assert(statuses[0] === 200 && statuses[1] === 409, `participant revision race ${statuses.join(",")}`);
    assert(raced.find(({ response }) => response.status === 409)?.body?.code === "PARTICIPANT_PLAN_REVISION_CONFLICT", "participant revision conflict code missing");
  });
  await report.check("organizer may coordinate participants while domestic flights stay hidden", async () => {
    const snapshot = await request(`/api/trips/${groupTripId}/participant-transport`, { headers: bearer(sessions.ORGANIZER.accessToken) });
    const member = snapshot.body.participants.find((participant) => participant.userId === sessions.MEMBER.user.id);
    const current = snapshot.body.plans.find((plan) => plan.membershipId === member.membershipId);
    const coordinated = await request(`/api/trips/${groupTripId}/participant-transport/${member.membershipId}`, {
      method: "PUT",
      headers: bearer(sessions.ORGANIZER.accessToken),
      body: JSON.stringify({
        revision: current.revision,
        originQuery: "Moscow, Russia",
        returnQuery: "Moscow, Russia",
        transitQueries: [],
        destinationStopId: mirStopId,
        outboundAt: "2026-08-10T06:00:00.000Z",
        returnAt: "2026-08-13T18:00:00.000Z",
        mode: "car",
        currency: "BYN",
        confirm: true,
      }),
    });
    assert(coordinated.response.status === 200, `organizer participant save ${coordinated.response.status}`);
    const domesticFlight = await request(`/api/trips/${groupTripId}/participant-transport/${member.membershipId}`, {
      method: "PUT",
      headers: bearer(sessions.ORGANIZER.accessToken),
      body: JSON.stringify({
        revision: coordinated.body.plan.revision,
        originQuery: "Minsk, Belarus",
        returnQuery: "Minsk, Belarus",
        transitQueries: [],
        destinationStopId: mirStopId,
        outboundAt: "2026-08-10T06:00:00.000Z",
        returnAt: "2026-08-13T18:00:00.000Z",
        mode: "flight",
        currency: "BYN",
        confirm: true,
      }),
    });
    assert(domesticFlight.response.status === 422 && domesticFlight.body?.code === "DOMESTIC_FLIGHT_HIDDEN", `domestic participant flight ${domesticFlight.response.status}/${domesticFlight.body?.code}`);
  });
  await report.check("guest draft creates no trip before confirmed import", async () => {
    const before = await request(`/api/trips/${guestDraftId}`, { headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(before.response.status === 404, `guest draft already persisted ${before.response.status}`);
    const unconfirmed = await request("/api/guest-planner/import", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ token: guestDraftToken, confirm: false }) });
    assert(unconfirmed.response.status === 400, `unconfirmed import ${unconfirmed.response.status}`);
    const tampered = await request("/api/guest-planner/import", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ token: `${guestDraftToken.slice(0, -2)}aa`, confirm: true }) });
    assert(tampered.response.status === 400, `tampered import ${tampered.response.status}`);
    const expired = await request("/api/guest-planner/import", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ token: expiredGuestDraftToken, confirm: true }) });
    assert(expired.response.status === 410, `expired import ${expired.response.status}`);
    const after = await request(`/api/trips/${guestDraftId}`, { headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(after.response.status === 404, `rejected import persisted ${after.response.status}`);
  });
  await report.check("guest draft confirmed import is exactly once", async () => {
    const concurrent = await Promise.all([
      request("/api/guest-planner/import", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ token: guestDraftToken, confirm: true }) }),
      request("/api/guest-planner/import", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ token: guestDraftToken, confirm: true }) }),
    ]);
    const statuses = concurrent.map(({ response }) => response.status).sort();
    assert(statuses[0] === 200 && statuses[1] === 201, `concurrent import ${statuses.join(",")}`);
    assert(concurrent.every(({ body }) => body?.tripId === guestDraftId), "concurrent import returned another trip");
    assert(concurrent.filter(({ body }) => body?.created === true).length === 1, "concurrent import created more than once");
    guestImportedTripId = guestDraftId;
    const second = await request("/api/guest-planner/import", { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ token: guestDraftToken, confirm: true }) });
    assert(second.response.status === 200 && second.body?.tripId === guestDraftId && second.body?.created === false, `repeat import ${second.response.status}`);
    const trips = await request("/api/trips", { headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(trips.response.status === 200 && trips.body.filter((trip) => trip.id === guestDraftId).length === 1, "import created duplicate trip");
  });
  await report.check("cleanup guest planner imported trip", async () => {
    const { response } = await request(`/api/trips/${guestImportedTripId}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    assert(response.status === 204, `guest import cleanup ${response.status}`);
    guestImportedTripId = null;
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
  await report.check("outsider cannot join by trip id", async () => {
    const { response, body } = await request("/api/trips/join-by-trip", { method: "POST", headers: bearer(sessions.OUTSIDER.accessToken), body: JSON.stringify({ tripId: createdTripId }) });
    assert(response.status === 410 && body?.code === "VALID_INVITE_REQUIRED", `join-by-trip ${response.status}`);
  });
  await report.check("organizer creates addressed hashed-token invite", async () => {
    const { response, body } = await request(`/api/trips/${createdTripId}/invite`, {
      method: "POST",
      headers: bearer(sessions.ORGANIZER.accessToken),
      body: JSON.stringify({ emails: [credentials.find((item) => item.role === "MEMBER").email] }),
    });
    const result = body?.results?.[0];
    assert(response.status === 201 && result?.id && result?.url, `invite create ${response.status}`);
    assert(["pending", "delivery_failed"].includes(result.status), `invite delivery state ${result?.status}`);
    memberInviteToken = new URL(result.url).searchParams.get("token");
    assert(memberInviteToken && memberInviteToken !== createdTripId, "invite leaked/reused trip id");
  });
  await report.check("public invite preview is minimal", async () => {
    const { response, body } = await request(`/api/trips/invites/${encodeURIComponent(memberInviteToken)}`);
    assert(response.status === 200 && body?.status === "pending" && body?.trip?.id === createdTripId, `invite preview ${response.status}`);
    assert(!body.trip.description && !body.trip.budget && !body.trip.members && !body.email, "invite preview leaked sensitive details");
  });
  await report.check("addressed invite rejects wrong email", async () => {
    const { response, body } = await request(`/api/trips/invites/${encodeURIComponent(memberInviteToken)}/accept`, {
      method: "POST",
      headers: bearer(sessions.OUTSIDER.accessToken),
      body: JSON.stringify({}),
    });
    assert(response.status === 403 && body?.code === "INVITE_EMAIL_MISMATCH", `wrong email ${response.status}`);
  });
  await report.check("valid invite accept is idempotent", async () => {
    const first = await request(`/api/trips/invites/${encodeURIComponent(memberInviteToken)}/accept`, {
      method: "POST",
      headers: bearer(sessions.MEMBER.accessToken),
      body: JSON.stringify({}),
    });
    const second = await request(`/api/trips/invites/${encodeURIComponent(memberInviteToken)}/accept`, {
      method: "POST",
      headers: bearer(sessions.MEMBER.accessToken),
      body: JSON.stringify({}),
    });
    assert(first.response.status === 200 && second.response.status === 200, `accept ${first.response.status}/${second.response.status}`);
    assert(second.body?.alreadyAccepted === true, "repeat accept was not idempotent");
  });
  await report.check("member cannot invite", async () => {
    const { response } = await request(`/api/trips/${createdTripId}/invite`, {
      method: "POST",
      headers: bearer(sessions.MEMBER.accessToken),
      body: JSON.stringify({ emails: [credentials.find((item) => item.role === "OUTSIDER").email] }),
    });
    assert(response.status === 403, `member invite ${response.status}`);
  });
  await report.check("decline is idempotent and creates no membership", async () => {
    const created = await request(`/api/trips/${createdTripId}/invite`, {
      method: "POST",
      headers: bearer(sessions.ORGANIZER.accessToken),
      body: JSON.stringify({ emails: [credentials.find((item) => item.role === "OUTSIDER").email] }),
    });
    const token = new URL(created.body.results[0].url).searchParams.get("token");
    const first = await request(`/api/trips/invites/${encodeURIComponent(token)}/decline`, { method: "POST", headers: bearer(sessions.OUTSIDER.accessToken), body: "{}" });
    const second = await request(`/api/trips/invites/${encodeURIComponent(token)}/decline`, { method: "POST", headers: bearer(sessions.OUTSIDER.accessToken), body: "{}" });
    assert(first.response.status === 200 && second.response.status === 200 && second.body?.alreadyDeclined, `decline ${first.response.status}/${second.response.status}`);
    const read = await request(`/api/trips/${createdTripId}`, { headers: bearer(sessions.OUTSIDER.accessToken) });
    assert(read.response.status === 404, `decline created membership ${read.response.status}`);
  });
  await report.check("revoked token cannot join", async () => {
    const created = await request(`/api/trips/${createdTripId}/invite-link`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: "{}" });
    const token = new URL(created.body.url).searchParams.get("token");
    const revoked = await request(`/api/trips/${createdTripId}/invites/${encodeURIComponent(created.body.id)}/revoke`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: "{}" });
    const accepted = await request(`/api/trips/invites/${encodeURIComponent(token)}/accept`, { method: "POST", headers: bearer(sessions.OUTSIDER.accessToken), body: "{}" });
    assert(revoked.response.status === 204 && accepted.response.status === 409 && accepted.body?.code === "INVITE_REVOKED", `revoked accept ${accepted.response.status}`);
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
  await report.check("chat of a trip without a paid plan asks for the plan", async () => {
    const trips = await request("/api/trips", { headers: bearer(sessions.ORGANIZER_B.accessToken) });
    const { response, body } = await request(`/api/trips/${trips.body[0].id}/messages`, { headers: bearer(sessions.ORGANIZER_B.accessToken) });
    assert(response.status === 402 && body?.code === "SUBSCRIPTION_REQUIRED", `free chat ${response.status}/${body?.code}`);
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
  await report.check("closed group is read-only and organizer can restore it", async () => {
    const closed = await request(`/api/trips/${createdTripId}/group/status`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ status: "closed" }) });
    const blocked = await request(`/api/trips/${createdTripId}/messages`, { method: "POST", headers: bearer(sessions.MEMBER.accessToken), body: JSON.stringify({ text: "must not persist" }) });
    const history = await request(`/api/trips/${createdTripId}/messages`, { headers: bearer(sessions.MEMBER.accessToken) });
    const restored = await request(`/api/trips/${createdTripId}/group/status`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: JSON.stringify({ status: "active" }) });
    assert(closed.response.status === 200 && blocked.response.status === 409 && history.response.status === 200 && restored.response.status === 200, `group lifecycle ${closed.response.status}/${blocked.response.status}/${history.response.status}/${restored.response.status}`);
  });
  await report.check("organizer removes member and access is revoked", async () => {
    const removed = await request(`/api/trips/${createdTripId}/members/${sessions.MEMBER.user.id}`, { method: "DELETE", headers: bearer(sessions.ORGANIZER.accessToken) });
    const read = await request(`/api/trips/${createdTripId}`, { headers: bearer(sessions.MEMBER.accessToken) });
    assert(removed.response.status === 204 && read.response.status === 404, `member remove ${removed.response.status}/${read.response.status}`);
  });
  await report.check("member can rejoin by a fresh invite and leave", async () => {
    const created = await request(`/api/trips/${createdTripId}/invite-link`, { method: "POST", headers: bearer(sessions.ORGANIZER.accessToken), body: "{}" });
    const token = new URL(created.body.url).searchParams.get("token");
    const accepted = await request(`/api/trips/invites/${encodeURIComponent(token)}/accept`, { method: "POST", headers: bearer(sessions.MEMBER.accessToken), body: "{}" });
    const left = await request(`/api/trips/${createdTripId}/leave`, { method: "POST", headers: bearer(sessions.MEMBER.accessToken), body: "{}" });
    const read = await request(`/api/trips/${createdTripId}`, { headers: bearer(sessions.MEMBER.accessToken) });
    assert(accepted.response.status === 200 && left.response.status === 204 && read.response.status === 404, `member leave ${accepted.response.status}/${left.response.status}/${read.response.status}`);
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
if (guestImportedTripId) console.error(`Manual cleanup required for guest planner trip ${guestImportedTripId}`);
if (output.results.some((item) => item.status === "failed")) process.exitCode = 1;
if (process.env.QA_REQUIRE_AUTH === "1" && output.results.some((item) => item.status === "skipped")) process.exitCode = 2;
