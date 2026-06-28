import type { Trip } from "@/store/tripsStore";
import type { TripCreationState } from "@/types/tripCreationState";

/** Trip is visible on My Trips and in trip pickers only after onboarding is finished. */
export function isTripListedInDashboard(trip: Trip): boolean {
  const cs = trip.creationState;
  if (!cs) return true;
  if (cs.onboardingCompleted === true) return true;
  // Trips created outside the onboarding wizard (chat, legacy flows).
  if (cs.tripType == null) return true;
  // Legacy trips that finished the wizard before onboardingCompleted existed.
  if (cs.onboardingCompleted !== false && cs.step === "placeholder") return true;
  // In-progress onboarding (including summary before "Open planner").
  return false;
}

export function getListedTrips(trips: Trip[]): Trip[] {
  return trips.filter(isTripListedInDashboard);
}

export function findIncompleteOnboardingDraft(trips: Trip[]): Trip | undefined {
  return trips
    .filter((trip) => isOnboardingCreationState(trip.creationState))
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )[0];
}

export function isOnboardingCreationState(cs: TripCreationState | undefined): boolean {
  if (!cs || cs.onboardingCompleted === true) return false;
  if (cs.tripType == null) return false;
  if (cs.onboardingCompleted !== false && cs.step === "placeholder") return false;
  return true;
}
