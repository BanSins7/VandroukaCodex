import assert from "node:assert/strict";
import {
  isBelarusCoordinates,
  isBulkRouteMutation,
  isDynamicTravelRequest,
  isUnsafeLiveSource,
  validateAlesyaAction,
} from "../src/lib/alesyaPolicy";
import {
  generateHotelBookingUrl,
  generateTransportBookingUrl,
  verifyTransportBookingUrls,
} from "../src/lib/bookingUrls";
import { buildRoutePlanFromPlaces } from "../src/lib/tripLocationRouteSync";

assert.equal(isBelarusCoordinates([53.4514, 26.4724]), true, "Mir must be a valid Belarus POI");
assert.equal(isBelarusCoordinates([55.7558, 37.6173]), false, "Moscow must not be a Belarus tourist POI");

assert.equal(validateAlesyaAction({
  type: "add-stop",
  payload: { name: "Мирский замок", coordinates: [53.4514, 26.4724] },
}).valid, true);
assert.equal(validateAlesyaAction({
  type: "add-stop",
  payload: { name: "Красная площадь", coordinates: [55.7558, 37.6173] },
}).valid, false);
assert.equal(validateAlesyaAction({
  type: "add-transit-stop",
  payload: { name: "Подбор друзей: Москва", coordinates: [55.7558, 37.6173] },
}).valid, true);
assert.equal(validateAlesyaAction({
  type: "set-dates",
  payload: { startDate: "2026-08-12", endDate: "2026-08-10" },
}).valid, false);
assert.equal(validateAlesyaAction({ type: "set-budget", payload: { amount: 0, currency: "BYN" } }).valid, true);
assert.equal(validateAlesyaAction({ type: "set-budget", payload: { amount: 5001, currency: "BYN" } }).valid, true);
assert.equal(validateAlesyaAction({ type: "set-budget", payload: { amount: 1_000_001, currency: "BYN" } }).valid, false);
assert.equal(validateAlesyaAction({ type: "set-transport", payload: { transport: "teleport" } }).valid, false);

assert.equal(isBulkRouteMutation("добавь 20 дворцов"), true);
assert.equal(isBulkRouteMutation("добавь Мирский замок"), false);
assert.equal(isDynamicTravelRequest("найди отель по маршруту"), true);
assert.equal(isUnsafeLiveSource("Хронология протестов в Беларуси", "https://example.com/news"), true);

const flight = generateTransportBookingUrl({
  mode: "flight",
  from: "Москва",
  to: "Минск",
  departDate: "2026-08-12",
  returnDate: "2026-08-16",
  passengers: 2,
});
assert.ok(flight?.includes("moscow--minsk") || flight?.includes("MOW") || flight?.includes("origin_iata=MOW"));

const sameFlight = generateTransportBookingUrl({
  mode: "flight",
  from: "Минск",
  to: "Минск",
  departDate: "2026-08-12",
});
assert.equal(sameFlight, null, "Same-city flights must not be offered");

const hotel = generateHotelBookingUrl({
  city: "Брест",
  checkIn: "2026-08-12",
  checkOut: "2026-08-14",
  guests: 2,
});
assert.ok(hotel?.includes("ss=%D0%91%D1%80%D0%B5%D1%81%D1%82"));
assert.ok(hotel?.includes("checkin=2026-08-12"));
assert.equal(verifyTransportBookingUrls().ok, true);

const sparseLongTrip = buildRoutePlanFromPlaces([
  { id: "mir", name: "Мирский замок", description: "", coordinates: [53.4514, 26.4724] },
  { id: "nesvizh", name: "Несвижский замок", description: "", coordinates: [53.2226, 26.6914] },
], 14, { tripDays: 14, travelerCount: 2, budgetAmount: 3500, budgetCurrency: "BYN", budgetMode: "use-budget", budgetAllocation: { transport: 30, stay: 30, food: 20, fun: 20 } });
const generatedHotels = sparseLongTrip.stops.filter((stop) => stop.type === "accommodation" && stop.requiresUserChoice);
assert.ok(generatedHotels.length <= 1, "Sparse long trips must not be padded with repeated hotels");
assert.deepEqual(
  sparseLongTrip.stops.filter((stop) => stop.type === "attraction").map((stop) => stop.day),
  [1, 14],
  "Sparse routes must span the selected trip range",
);
assert.ok(sparseLongTrip.stops.every((stop) => stop.day <= 14), "No generated content after the trip range");

const selectionOnlyPlan = buildRoutePlanFromPlaces([
  { id: "mir", name: "Мирский замок", description: "", coordinates: [53.4514, 26.4724] },
  { id: "nesvizh", name: "Несвижский замок", description: "", coordinates: [53.2226, 26.6914] },
], 2, {
  tripDays: 2,
  includeServicePlaceholders: false,
});
assert.equal(
  selectionOnlyPlan.stops.some((stop) => stop.type === "restaurant" || stop.type === "accommodation"),
  false,
  "Onboarding must not add food/lodging before an explicit click",
);

const explicitServicePlan = buildRoutePlanFromPlaces([
  { id: "mir", name: "Мирский замок", description: "", coordinates: [53.4514, 26.4724] },
  {
    id: "food-mir",
    anchorId: "mir",
    type: "restaurant",
    name: "Проверенное кафе",
    description: "",
    coordinates: [53.452, 26.473],
  },
], 1, {
  tripDays: 1,
  includeServicePlaceholders: false,
});
assert.deepEqual(
  explicitServicePlan.stops.filter((stop) => stop.type === "restaurant").map((stop) => stop.id),
  ["food-mir"],
  "Only explicitly selected service stops may enter the onboarding route",
);

console.log("Alesya policy/booking checks passed");
