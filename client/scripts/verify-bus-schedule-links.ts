/**
 * Verify bus schedule action links: no Google Search, no raw-attraction URLs,
 * same-city → local-route, intercity → Yandex schedule/help, missing date → unavailable.
 *
 * Run: npx tsx scripts/verify-bus-schedule-links.ts
 */
import { resolveTransportSegmentAction } from "../src/lib/onboardingTransportLinks";
import { isSameCity, resolveTransportNode } from "../src/lib/transportNodeResolver";

type Mode = "train" | "bus" | "car" | "taxi";

interface Case {
  from: string;
  to: string;
  mode?: Mode;
  date?: string | null;
  expectSameCity?: boolean;
  expectActionType?: string[];
  expectNoGoogleSearch?: boolean;
  description: string;
}

const cases: Case[] = [
  {
    from: "Belarusian State Museum of the Great Patriotic War",
    to: "National Art Museum of the Republic of Belarus",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: true,
    expectActionType: ["local-route", "map"],
    description: "Same-city museum → museum must NOT produce a bus schedule link",
  },
  {
    from: "National Art Museum of the Republic of Belarus",
    to: "MTZ Industrial Tour",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: true,
    expectActionType: ["local-route", "map"],
    description: "Same-city attraction pair → local-route fallback",
  },
  {
    from: "Minsk",
    to: "Brest Fortress",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    description: "Intercity Minsk → Brest should resolve Brest (not Brest Fortress station)",
  },
  {
    from: "Minsk",
    to: "Mir Castle",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    description: "Mir Castle must NOT be used as a station name",
  },
  {
    from: "Brest Fortress",
    to: "Belovezhskaya Pushcha",
    mode: "bus",
    date: "2026-07-15",
    expectActionType: ["help", "schedule-help", "unavailable", "local-route", "map"],
    description: "Uncertain endpoints → help/map fallback, never a fake bus link",
  },
  {
    from: "Moscow",
    to: "Minsk",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    description: "External start Moscow → Minsk intercity bus",
  },
  {
    from: "Minsk",
    to: "Brest",
    mode: "bus",
    date: null,
    expectActionType: ["unavailable"],
    description: "Missing date must not produce a bus schedule link",
  },
];

let failures = 0;
for (const c of cases) {
  const mode = (c.mode ?? "bus") as Mode;
  const dateStr = c.date ?? null;
  const td = dateStr
    ? { startDate: dateStr, endDate: dateStr, departureDate: dateStr, returnDate: null, flexibleDates: false }
    : { startDate: null, endDate: null, departureDate: null, returnDate: null, flexibleDates: false };
  const action = resolveTransportSegmentAction(mode, c.from, c.to, td, "en");
  const fn = resolveTransportNode(c.from);
  const tn = resolveTransportNode(c.to);
  const same = isSameCity(fn, tn);

  const errors: string[] = [];
  if (c.expectSameCity === true && !same) errors.push(`expected sameCity=true, got false`);
  if (c.expectSameCity === false && same) errors.push(`expected sameCity=false, got true`);
  if (c.expectActionType && !c.expectActionType.includes(action.actionType)) {
    errors.push(`expected actionType in ${JSON.stringify(c.expectActionType)}, got "${action.actionType}"`);
  }
  if (action.actionUrl && /google\.com\/search/.test(action.actionUrl)) {
    errors.push(`actionUrl contains google.com/search: ${action.actionUrl}`);
  }
  // Attraction titles must never appear as Yandex train/bus station params,
  // but they ARE legitimate in Google Maps origin/destination (POI + city).
  if (action.actionUrl) {
    const isYandexSchedule = /travel\.yandex\.ru\/trains\/|rasp\.yandex\.by\/bus\//.test(action.actionUrl);
    if (isYandexSchedule && /(museum|castle|fortress|pushcha|industrial)/i.test(action.actionUrl)) {
      errors.push(`Yandex schedule URL contains raw attraction title: ${action.actionUrl}`);
    }
  }
  if (mode === "bus" && action.actionUrl && action.actionType === "schedule" && !/rasp\.yandex|travel\.yandex/.test(action.actionUrl)) {
    errors.push(`bus schedule URL is not a Yandex URL: ${action.actionUrl}`);
  }
  if (!dateStr && action.actionUrl) {
    errors.push(`missing date should produce no actionUrl, got ${action.actionUrl}`);
  }
  if (!dateStr && !action.dateRequired) {
    errors.push(`missing date should set dateRequired=true`);
  }

  const status = errors.length === 0 ? "PASS" : "FAIL";
  if (errors.length > 0) failures += errors.length;
  console.log(`[${status}] ${c.description}`);
  console.log(`  case: ${c.from} -> ${c.to} (${mode}, date=${dateStr ?? "∅"})`);
  console.log(`  fromCity=${fn.city} (${fn.confidence})  toCity=${tn.city} (${tn.confidence})  sameCity=${same}`);
  console.log(`  actionType=${action.actionType}  actionUrl=${action.actionUrl ?? "∅"}  dateRequired=${action.dateRequired ?? false}`);
  if (errors.length) for (const e of errors) console.log(`  ✗ ${e}`);
  console.log("");
}

console.log(failures === 0 ? "\n✅ All bus schedule link checks passed." : `\n❌ ${failures} check(s) failed.`);
if (failures > 0) process.exit(1);
