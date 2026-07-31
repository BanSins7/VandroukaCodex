import assert from "node:assert/strict";
import {
  GUEST_PLANNER_MAX_STORAGE_BYTES,
  parseGuestImportDraft,
  parsePlannerSession,
} from "../src/lib/guestPlanner.js";
import { safePostAuthRedirect } from "../src/lib/postAuthRedirect.js";

const now = Date.parse("2026-07-31T12:00:00.000Z");
const validForm = {
  draftId: "80000000-0000-4000-8000-000000000001",
  departure: { label: "Moscow", country: "Russia", city: "Moscow" },
  destination: "belarus",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  travelers: 2,
  budget: 0,
  interests: ["culture"],
  poiIds: ["qa-poi-mir-culture"],
  locale: "en",
};
const session = JSON.stringify({ version: 1, expiresAt: now + 60_000, step: 2, form: validForm });
assert.equal(parsePlannerSession(session, now)?.step, 2);
assert.equal(parsePlannerSession(JSON.stringify({ version: 2, expiresAt: now + 60_000, step: 2, form: validForm }), now), null);
assert.equal(parsePlannerSession(JSON.stringify({ version: 1, expiresAt: now - 1, step: 2, form: validForm }), now), null);
assert.equal(parsePlannerSession(JSON.stringify({ version: 1, expiresAt: now + 60_000, step: 2, form: { ...validForm, poiIds: ["1", "2", "3", "4", "5", "6"] } }), now), null);
assert.equal(parsePlannerSession("x".repeat(GUEST_PLANNER_MAX_STORAGE_BYTES + 1), now), null);

const importDraft = JSON.stringify({
  version: 1,
  expiresAt: new Date(now + 60_000).toISOString(),
  token: "signed.payload.token-with-safe-length",
  summary: { startDate: "2026-08-10", endDate: "2026-08-12", budget: 0, travelers: 2, placeNames: ["Mir Castle"] },
});
assert.equal(parseGuestImportDraft(importDraft, now)?.summary.placeNames.length, 1);
assert.equal(parseGuestImportDraft(importDraft, now + 120_000), null);
assert.equal(parseGuestImportDraft(importDraft.replace("Mir Castle", "x".repeat(200)), now), null);

assert.equal(safePostAuthRedirect("/en/planner/import"), "/en/planner/import");
assert.equal(safePostAuthRedirect("https://evil.example/steal"), null);
assert.equal(safePostAuthRedirect("//evil.example/steal"), null);
assert.equal(safePostAuthRedirect("/planner\\evil"), null);

console.log("guest planner client contract: 12/12 assertions passed");
