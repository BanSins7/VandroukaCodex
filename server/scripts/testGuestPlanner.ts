import assert from "node:assert/strict";
import {
  GUEST_PLANNER_MAX_TOKEN_BYTES,
  guestPlannerInputSchema,
  isGuestPoiInsideBelarus,
  signGuestPlannerDraft,
  verifyGuestPlannerDraft,
} from "../src/guestPlanner/contracts.js";

const now = Date.parse("2026-07-31T12:00:00.000Z");
const secret = "qa-guest-planner-contract-secret";
const validInput = {
  draftId: "80000000-0000-4000-8000-000000000001",
  departure: { label: "Moscow, Russia", country: "Russia", city: "Moscow" },
  destination: "belarus",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  travelers: 2,
  budget: 500,
  interests: ["culture", "nature"],
  poiIds: ["qa-poi-mir-culture"],
  locale: "en",
};

assert.equal(guestPlannerInputSchema.parse(validInput).travelers, 2);
for (const travelers of [0, 9, 1.5]) {
  assert.equal(guestPlannerInputSchema.safeParse({ ...validInput, travelers }).success, false);
}
for (const budget of [-1, 1_000_001, 0.5]) {
  assert.equal(guestPlannerInputSchema.safeParse({ ...validInput, budget }).success, false);
}
assert.equal(
  guestPlannerInputSchema.safeParse({ ...validInput, startDate: "2026-08-13", endDate: "2026-08-12" }).success,
  false,
);
assert.equal(
  guestPlannerInputSchema.safeParse({ ...validInput, poiIds: ["1", "2", "3", "4", "5", "6"] }).success,
  false,
);
assert.equal(isGuestPoiInsideBelarus(53.4515, 26.4731), true);
assert.equal(isGuestPoiInsideBelarus(55.7558, 37.6173), false);
assert.equal(isGuestPoiInsideBelarus(0, 0), false);

const normalized = guestPlannerInputSchema.parse(validInput);
const token = signGuestPlannerDraft(normalized, { now, secret });
assert(token.length < GUEST_PLANNER_MAX_TOKEN_BYTES);
assert.deepEqual(verifyGuestPlannerDraft(token, { now: now + 1_000, secret }).input, normalized);

const tampered = `${token.slice(0, -2)}aa`;
assert.throws(() => verifyGuestPlannerDraft(tampered, { now: now + 1_000, secret }), /signature/i);
assert.throws(() => verifyGuestPlannerDraft(token, { now: now + 3 * 60 * 60 * 1_000, secret }), /expired/i);
assert.throws(() => verifyGuestPlannerDraft("x".repeat(GUEST_PLANNER_MAX_TOKEN_BYTES + 1), { now, secret }), /large/i);

console.log("guest planner contract: 18/18 assertions passed");
