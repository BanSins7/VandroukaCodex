/** Which trips the "My trips" list shows and which draft the onboarding may continue. */
import assert from "node:assert/strict";
import { findIncompleteOnboardingDraft, isAbandonedTripShell, isOnboardingCreationState, isTripListedInDashboard, isUnfinishedTripShell } from "../src/lib/tripList";
import type { Trip } from "../src/types/trip";

const trip = (id: string, creationState: unknown, extra: Partial<Trip> = {}) =>
  ({ id, name: id, updatedAt: "2026-10-09T14:00:00Z", creationState, ...extra }) as Trip;
const draft = { onboardingCompleted: false, step: "dates", tripType: "solo" };
const completed = { onboardingCompleted: true, step: "placeholder", tripType: "solo" };
const legacy = { step: "dates", tripType: "solo" };

// An unfinished draft stays hidden even after its dates are entered.
assert.equal(isTripListedInDashboard(trip("draft", draft, { startDate: "2026-11-05" })), false);
// A completed trip is listed and never reused as a draft.
const renamed = trip("renamed", completed, { name: "Москва", startDate: "2026-11-05" });
assert.equal(isTripListedInDashboard(renamed), true);
assert.equal(findIncompleteOnboardingDraft([renamed]), undefined);
// A trip without the marker is an old trip, not a draft that may be overwritten.
const old = trip("legacy", legacy, { name: "Москва", startDate: "2026-11-05" });
assert.equal(isOnboardingCreationState(old.creationState), false);
assert.equal(findIncompleteOnboardingDraft([old]), undefined);
assert.equal(isTripListedInDashboard(old), true);
// The newest unfinished draft is the one to continue.
assert.equal(
  findIncompleteOnboardingDraft([
    renamed,
    trip("older-draft", draft, { updatedAt: "2026-10-01T10:00:00Z" }),
    trip("newer-draft", draft),
  ])?.id,
  "newer-draft",
);
// An empty shell may be purged, a draft and a listed trip may not.
assert.equal(isUnfinishedTripShell(trip("shell", { onboardingCompleted: false, step: "type", tripType: null })), true);
assert.equal(isUnfinishedTripShell(trip("draft", draft)), false);
assert.equal(isUnfinishedTripShell(renamed), false);
// A shell that appeared a moment ago may be a trip being created in another tab.
const shell = trip("shell", { onboardingCompleted: false, step: "type", tripType: null });
const touched = Date.parse(shell.updatedAt);
assert.equal(isAbandonedTripShell(shell, touched + 59 * 60_000), false);
assert.equal(isAbandonedTripShell(shell, touched + 61 * 60_000), true);
assert.equal(isAbandonedTripShell(renamed, touched + 61 * 60_000), false);
console.log("trip list checks passed");
