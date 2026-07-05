import assert from "node:assert/strict";
import { detectAlesyaLanguage } from "../src/lib/alesyaLocalization";
import { estimateAlesyaTripBudget } from "../src/lib/alesyaBudgetGuard";
import { detectAlesyaIntent } from "../src/lib/alesyaDialogue";
import type { Trip } from "../src/store/tripsStore";

const baseTrip: Trip = {
  id: "smoke",
  name: "Smoke",
  description: "",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  aiMessages: [],
  route: null,
  groupMessages: [],
  routePoints: [],
  totalBudget: 0,
  bookings: [],
  participantIds: [],
  members: [],
  pendingInvites: [],
  tasks: [],
  liveLocations: [],
  activityVotes: {},
  itinerary: {},
  creationState: {
    onboardingCompleted: true,
    step: "done",
    tripType: "solo",
    selectedFriends: [],
    emailInvites: [],
    budgetMode: "use-budget",
    budgetAmount: 0,
    budgetCurrency: "BYN",
    budgetAllocation: { transport: 30, stay: 45, food: 15, fun: 10 },
    departureLocation: { label: "Минск", city: "Минск", country: "Belarus", source: "test" },
    selectedTripGoal: "culture",
    customTripGoal: "",
    travelDates: {
      departureDate: "2026-07-10",
      returnDate: "2026-07-12",
      flexibleDates: false,
    },
    routePlanning: {
      selectedRouteStops: [],
      recommendedPlaceIds: [],
      selectedPlaceModalId: null,
      lastAlesyaQuery: "",
    },
    transport: { preferredTransport: "car", segments: [] },
  },
};

assert.equal(detectAlesyaLanguage("найди отель по маршруту", "ru"), "ru");
assert.equal(detectAlesyaIntent("найди отель по маршруту"), "hotels");
assert.equal(detectAlesyaIntent("АЗС по пути"), "activities");

const zeroBudget = estimateAlesyaTripBudget(baseTrip);
assert.equal(zeroBudget.totalBudgetByn, 0);
assert.deepEqual(zeroBudget.allowedTransport, ["walk"]);
assert.equal(zeroBudget.accommodationByn, 0);

const paidTrip = {
  ...baseTrip,
  totalBudget: 1200,
  creationState: {
    ...baseTrip.creationState!,
    budgetAmount: 1200,
  },
};
const paidBudget = estimateAlesyaTripBudget(paidTrip);
assert.equal(paidBudget.totalBudgetByn, 1200);
assert.ok(paidBudget.totalEstimateByn > 0);

console.info("Alesya smoke tests passed");
