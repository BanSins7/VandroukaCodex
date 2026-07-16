import {
  resolveTransportNode,
  isSameCity,
} from "../src/lib/transportNodeResolver";
import {
  resolveTransportSegmentAction,
} from "../src/lib/onboardingTransportLinks";

type ResolverInput = Parameters<typeof resolveTransportNode>[0];

const cases: Array<{ from: ResolverInput; to: ResolverInput; mode?: "train" | "bus" | "car" | "taxi"; date?: string }> = [
  { from: "National Art Museum of the Republic of Belarus", to: "MTZ Industrial Tour", mode: "train", date: "2026-07-15" },
  { from: "Minsk", to: "Brest Fortress", mode: "train", date: "2026-07-15" },
  { from: "Minsk", to: "Mir Castle", mode: "train", date: "2026-07-15" },
  { from: "Brest Fortress", to: "Belovezhskaya Pushcha", mode: "bus", date: "2026-07-15" },
  { from: "Moscow", to: "Minsk", mode: "train", date: "2026-07-15" },
  { from: "Warsaw", to: "Minsk", mode: "train", date: "2026-07-15" },
  { from: "Minsk", to: "Brest", mode: "train" },
];

for (const c of cases) {
  const travelDates = c.date
    ? { startDate: c.date, endDate: c.date, departureDate: c.date, returnDate: null, flexibleDates: false }
    : { startDate: null, endDate: null, departureDate: null, returnDate: null, flexibleDates: false };
  const action = resolveTransportSegmentAction(
    (c.mode ?? "train") as "train",
    c.from,
    c.to,
    travelDates,
    "en",
  );
  const fromN = resolveTransportNode(c.from);
  const toN = resolveTransportNode(c.to);
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({
    case: `${String(c.from)} -> ${String(c.to)} (${c.mode ?? "train"}, date=${c.date ?? "∅"})`,
    sameCity: isSameCity(fromN, toN),
    fromCity: fromN.city,
    fromConfidence: fromN.confidence,
    toCity: toN.city,
    toConfidence: toN.confidence,
    actionType: action.actionType,
    actionUrl: action.actionUrl,
    dateRequired: action.dateRequired,
  }));
}
