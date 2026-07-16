import { buildRoutePlanFromPlaces, type RoutePlaceInput } from "../src/lib/tripLocationRouteSync";

const places: RoutePlaceInput[] = [
  {
    id: "minsk",
    name: "Minsk",
    description: "",
    coordinates: [53.9006, 27.559],
    city: "Minsk",
  },
  {
    id: "brest",
    name: "Brest",
    description: "",
    coordinates: [52.0976, 23.7341],
    city: "Brest",
  },
  {
    id: "grodno",
    name: "Grodno",
    description: "",
    coordinates: [53.6694, 23.8131],
    city: "Grodno",
  },
];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const trainPlan = buildRoutePlanFromPlaces(places, 3, { preferredTransport: "train" });
if (trainPlan.legs.some((leg) => leg.mode !== "train")) {
  fail(`train plan must not create non-train legs: ${trainPlan.legs.map((leg) => leg.mode).join(", ")}`);
}
if (trainPlan.legs.some((leg) => leg.duration !== "—" || leg.distance !== "-")) {
  fail("train plan must not use unverified car duration/distance placeholders");
}

const busPlan = buildRoutePlanFromPlaces(places, 3, { preferredTransport: "bus" });
if (busPlan.legs.some((leg) => leg.mode !== "bus")) {
  fail(`bus plan must not create non-bus legs: ${busPlan.legs.map((leg) => leg.mode).join(", ")}`);
}

const mixedPlan = buildRoutePlanFromPlaces(places, 3, { preferredTransport: "mixed" });
const mixedModes = mixedPlan.legs.map((leg) => leg.mode);
if (mixedModes.some((mode) => mode !== "transit")) {
  fail(`mixed public plan must stay generic until real API mode is known, got: ${mixedModes.join(", ")}`);
}

const carPlan = buildRoutePlanFromPlaces(places, 3, { preferredTransport: "car" });
if (carPlan.legs.some((leg) => leg.mode !== "drive")) {
  fail(`car plan must remain drive, got: ${carPlan.legs.map((leg) => leg.mode).join(", ")}`);
}

console.log("Public route leg mode checks passed.");
