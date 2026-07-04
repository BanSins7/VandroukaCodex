/**
 * Verify bus schedule action links: no Google Search, no raw-attraction URLs,
 * same-city → local-route, intercity → Yandex schedule/help, missing date → unavailable.
 *
 * Run: npx tsx scripts/verify-bus-schedule-links.ts
 */
import { resolveTransportSegmentAction } from "../src/lib/onboardingTransportLinks";
import { isSameCity, resolveBusTransportNode, resolveTransportNode } from "../src/lib/transportNodeResolver";

type Mode = "train" | "bus" | "car" | "taxi";

interface Case {
  from: string;
  to: string;
  mode?: Mode;
  date?: string | null;
  expectSameCity?: boolean;
  expectActionType?: string[];
  expectNoGoogleSearch?: boolean;
  expectBusHubResolved?: boolean;
  expectHubFrom?: string;
  expectHubTo?: string;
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
    expectHubFrom: "Minsk",
    expectHubTo: "Minsk",
    description: "Same-city museum → museum must NOT produce a bus schedule link",
  },
  {
    from: "National Art Museum of the Republic of Belarus",
    to: "MTZ Industrial Tour",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: true,
    expectActionType: ["local-route", "map"],
    expectHubFrom: "Minsk",
    expectHubTo: "Minsk",
    description: "Same-city attraction pair → local-route fallback",
  },
  {
    // ── Screenshot route tests ──────────────────────────────────────────────
    from: "Minsk",
    to: "Dzerzhinskaya Hill",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    expectBusHubResolved: true,
    expectHubFrom: "Minsk",
    expectHubTo: "Dzerzhinsk",
    description: "Minsk → Dzerzhinskaya Hill resolves to nearest hub Dzerzhinsk",
  },
  {
    from: "Dzerzhinskaya Hill",
    to: "Naliboki Forest",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectBusHubResolved: true,
    expectHubFrom: "Dzerzhinsk",
    expectHubTo: "Korelichi",
    expectActionType: ["schedule", "schedule-help"],
    description: "Dzerzhinskaya Hill → Naliboki Forest resolves via nearest hubs",
  },
  {
    from: "Naliboki Forest",
    to: "Novogrudok Castle Hill Viewpoint",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectBusHubResolved: true,
    expectHubFrom: "Korelichi",
    expectHubTo: "Novogrudok",
    expectActionType: ["schedule", "schedule-help"],
    description: "Naliboki Forest → Novogrudok viewpoint resolves via nearest hubs",
  },
  {
    from: "Novogrudok Castle Hill Viewpoint",
    to: "Sporovsky Nature Reserve",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectBusHubResolved: true,
    expectHubFrom: "Novogrudok",
    expectHubTo: "Bereza",
    expectActionType: ["schedule", "schedule-help"],
    description: "Novogrudok viewpoint → Sporovsky reserve resolves via nearest hubs",
  },
  {
    from: "Sporovsky Nature Reserve",
    to: "Aquatic Warbler's Country Ecotrail",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectBusHubResolved: true,
    expectHubFrom: "Bereza",
    expectHubTo: "Ivanovo",
    expectActionType: ["schedule", "schedule-help"],
    description: "Sporovsky Reserve → Warbler Ecotrail resolves via nearest hubs",
  },
  {
    from: "Aquatic Warbler's Country Ecotrail",
    to: "Zvanets Nature Reserve",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectBusHubResolved: true,
    expectHubFrom: "Ivanovo",
    expectHubTo: "Drogichin",
    expectActionType: ["schedule", "schedule-help"],
    description: "Warbler Ecotrail → Zvanets resolves via nearest hubs",
  },
  {
    // ── Spec-required tests ────────────────────────────────────────────────
    from: "Minsk",
    to: "Brest Fortress",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    expectHubFrom: "Minsk",
    expectHubTo: "Brest",
    description: "Intercity Minsk → Brest should resolve Brest (not Brest Fortress station)",
  },
  {
    from: "Minsk",
    to: "Mir Castle",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    expectHubFrom: "Minsk",
    expectHubTo: "Mir",
    description: "Mir Castle must NOT be used as a station name",
  },
  {
    from: "Brest Fortress",
    to: "Belovezhskaya Pushcha",
    mode: "bus",
    date: "2026-07-15",
    expectActionType: ["help", "schedule-help", "unavailable", "local-route", "map", "station-selection-needed"],
    expectHubFrom: "Brest",
    description: "Uncertain endpoints → help/map fallback, never a fake bus link",
  },
  {
    from: "Moscow",
    to: "Minsk",
    mode: "bus",
    date: "2026-07-15",
    expectSameCity: false,
    expectActionType: ["schedule", "schedule-help"],
    expectHubFrom: "Moscow",
    expectHubTo: "Minsk",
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
  const busFn = resolveBusTransportNode(c.from);
  const busTn = resolveBusTransportNode(c.to);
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
  // Attraction titles must never appear as Yandex station params on URL.
  if (action.actionUrl) {
    const isYandexSchedule = /travel\.yandex\.ru\/trains\/|rasp\.yandex\.by\/bus\//.test(action.actionUrl);
    if (isYandexSchedule && /(museum|castle|fortress|pushcha|industrial|warbler|naliboki|sporov|zvanets|ecotrail|dzerzhinskaya|hill|viewpoint|reserve)/i.test(action.actionUrl)) {
      errors.push(`Yandex schedule URL contains raw attraction/POI word: ${action.actionUrl}`);
    }
  }
  if (mode === "bus" && action.actionUrl && action.actionType === "schedule" && !/rasp\.yandex|travel\.yandex/.test(action.actionUrl)) {
    errors.push(`bus schedule URL is not a Yandex URL: ${action.actionUrl}`);
  }
  //---- Strict action model: Bus/Train must NEVER use Google Maps driving as
  // the PRIMARY action for any non-local-route action. Google Maps may appear
  // only as a *secondary* fallback (label "Open map route").
  const hasGoogleMapsDrivingPrimary = action.actionUrl
    && /google\.com\/maps\/dir/.test(action.actionUrl)
    && /travelmode=driving/.test(action.actionUrl);
  const allowedForPrimaryMap = ["local-route", "open-app", "map", "kiwitaxi"];
  if (
    (mode === "bus" || mode === "train") &&
    hasGoogleMapsDrivingPrimary &&
    !allowedForPrimaryMap.includes(action.actionType)
  ) {
    errors.push(`${mode} actionType="${action.actionType}" must not use Google Maps driving as primary: ${action.actionUrl}`);
  }
  // Any non-local/no-schedule action types MUST have null primary URL.
  if (
    ["schedule-help", "station-selection-needed", "help", "unavailable"].includes(
      action.actionType,
    ) &&
    action.actionUrl
  ) {
    errors.push(`${action.actionType} must have null primary actionUrl, got: ${action.actionUrl}`);
  }
  // Schedule action MUST be Yandex (not Google Maps).
  if (
    action.actionType === "schedule" &&
    action.actionUrl &&
    !/rasp\.yandex\.by\/bus\/|travel\.yandex\.ru\/trains\//.test(action.actionUrl)
  ) {
    errors.push(`schedule URL must be Yandex, got: ${action.actionUrl}`);
  }
  if (!dateStr && action.actionUrl) {
    errors.push(`missing date should produce no actionUrl, got ${action.actionUrl}`);
  }
  if (!dateStr && !action.dateRequired) {
    errors.push(`missing date should set dateRequired=true`);
  }
  // Bus hub resolution assertions.
  if (c.expectBusHubResolved === true) {
    if (!busFn.canQueryYandexBus || !busTn.canQueryYandexBus) {
      errors.push(`expected both bus nodes resolvable (canQueryYandexBus), got from=${busFn.canQueryYandexBus} to=${busTn.canQueryYandexBus}`);
    }
  }
  if (c.expectHubFrom && busFn.city !== c.expectHubFrom) {
    errors.push(`expected fromBusHub="${c.expectHubFrom}", got "${busFn.city ?? ""}"`);
  }
  if (c.expectHubTo && busTn.city !== c.expectHubTo) {
    errors.push(`expected toBusHub="${c.expectHubTo}", got "${busTn.city ?? ""}"`);
  }
  // Display title MUST use real route POI names, not the resolved hub city
  // alone (e.g. never "Minsk → Minsk" when from is a Minsk museum).
  if (action.displayTitle) {
    const [left, right] = action.displayTitle.split("→").map((s) => s.trim());
    if (left && right && left.toLowerCase() === right.toLowerCase() && (c.from !== c.to)) {
      errors.push(`displayTitle collapses to identical sides: ${action.displayTitle}`);
    }
  }

  const status = errors.length === 0 ? "PASS" : "FAIL";
  if (errors.length > 0) failures += errors.length;
  console.log(`[${status}] ${c.description}`);
  console.log(`  case: ${c.from} -> ${c.to} (${mode}, date=${dateStr ?? "∅"})`);
  console.log(`  fromCity=${fn.city} (${fn.confidence})  toCity=${tn.city} (${tn.confidence})  sameCity=${same}`);
  console.log(`  busFrom=${busFn.city ?? "?"} (${busFn.confidence}) busTo=${busTn.city ?? "?"} (${busTn.confidence}) canQuery=${busFn.canQueryYandexBus}/${busTn.canQueryYandexBus}`);
  console.log(`  actionType=${action.actionType}  actionUrl=${action.actionUrl ?? "∅"}  dateRequired=${action.dateRequired ?? false}`);
  console.log(`  displayTitle=${JSON.stringify(action.displayTitle)}  subtitleKey=${action.displaySubtitleKey ?? "∅"}  hubMapping=${action.busHubMapping ?? false}`);
  if (errors.length) for (const e of errors) console.log(`  ✗ ${e}`);
  console.log("");
}

console.log(failures === 0 ? "\n✅ All bus schedule link checks passed." : `\n❌ ${failures} check(s) failed.`);
if (failures > 0) process.exit(1);
