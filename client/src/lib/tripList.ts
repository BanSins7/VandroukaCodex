import type { Trip } from "@/store/tripsStore";
import type { TripCreationState } from "@/types/tripCreationState";

function hasTripDashboardContent(trip: Trip): boolean {
  if (trip.startDate || trip.endDate) return true;
  if (trip.locationPreviews?.length) return true;
  if (trip.route?.points?.length) return true;
  return false;
}

/** Trip is visible on My Trips and in trip pickers only after onboarding is finished. */
export function isTripListedInDashboard(trip: Trip): boolean {
  const cs = trip.creationState;
  if (!cs) return true;
  if (cs.onboardingCompleted === true) return true;
  // Never show a draft marked explicitly unfinished, even after dates are entered.
  if (cs.onboardingCompleted === false && cs.tripType != null && cs.step !== "placeholder") return false;
  // Trips with real content created outside onboarding (chat, quick create).
  if (hasTripDashboardContent(trip)) return true;
  // Legacy trips that finished the wizard before onboardingCompleted existed.
  if (cs.onboardingCompleted !== false && cs.step === "placeholder") return true;
  // In-progress onboarding (including summary before "Open planner").
  return false;
}

export function getListedTrips(trips: Trip[]): Trip[] {
  return trips.filter(isTripListedInDashboard);
}

/** Empty trip shells from TripSwitcher / workspace auto-create. They never appear in lists. */
export function isUnfinishedTripShell(trip: Trip): boolean {
  if (isTripListedInDashboard(trip)) return false;
  if (isOnboardingCreationState(trip.creationState)) return false;
  return true;
}

const SHELL_GRACE_MS = 60 * 60 * 1000;

/**
 * A trip that is being created right now, in another tab or on another device, looks
 * like an empty shell too. Only a shell that nobody has touched for an hour is abandoned.
 */
export function isAbandonedTripShell(trip: Trip, now = Date.now()): boolean {
  if (!isUnfinishedTripShell(trip)) return false;
  return !(now - Date.parse(trip.updatedAt) < SHELL_GRACE_MS);
}

export function findIncompleteOnboardingDraft(trips: Trip[]): Trip | undefined {
  return trips
    .filter((trip) => isOnboardingCreationState(trip.creationState) && !isTripListedInDashboard(trip))
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )[0];
}

export function isOnboardingCreationState(cs: TripCreationState | undefined): boolean {
  // Missing marker is a legacy trip, not an authorization to overwrite its name.
  if (!cs || cs.onboardingCompleted !== false) return false;
  if (cs.tripType == null) return false;
  if (cs.onboardingCompleted !== false && cs.step === "placeholder") return false;
  return true;
}
