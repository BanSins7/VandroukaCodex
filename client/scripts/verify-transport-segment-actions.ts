/**
 * Verify transport segment card display + action URLs across all 3 modes.
 *
 * Key invariants:
 *   - Card `displayTitle` is never `Minsk → Minsk` (or any `X → X` resolver-city
 *     title) — must use real route point names.
 *   - Car mode: actionUrl is a valid map directions URL using
 *     coordinates or `title, city`; NEVER `origin=Minsk&destination=Minsk`.
 *   - Train/Bus same-city: actionType === "local-route", URL is a transit map
 *     route (never a Yandex schedule).
 *   - Train/Bus intercity: actionType === "schedule", URL is rasp.yandex.by/bus
 *     or travel.yandex.ru/trains with valid slugs (no attraction names).
 *   - Missing date: actionType === "unavailable", no URL.
 *   - No google.com/search anywhere; no fromName=/toName= params.
 *
 * Run: npx tsx scripts/verify-transport-segment-actions.ts
 */
import { resolveTransportSegmentAction } from "../src/lib/onboardingTransportLinks";
import {
  isSameCity,
  resolveTransportNode,
} from "../src/lib/transportNodeResolver";
import type { CatalogLocation } from "../src/types/tripLocationsCatalog";
import type { TravelDates } from "../src/onboarding/onboardingTypes";

type Mode = "car" | "train" | "bus" | "taxi";
type ResolverInput = Parameters<typeof resolveTransportSegmentAction>[1];

const date = (d: string | null): TravelDates =>
  d
    ? { startDate: d, endDate: d, departureDate: d, returnDate: null, flexibleDates: false }
    : { startDate: null, endDate: null, departureDate: null, returnDate: null, flexibleDates: false };

// Fixture catalog locations with coordinates (real [lat, lng] tuple).
function catalog(
  id: string,
  name: string,
  city: string,
  lat: number,
  lng: number,
  category: CatalogLocation["category"] = "culture",
): CatalogLocation {
  return {
    id,
    nameKey: id,
    name,
    displayName: name,
    descriptionKey: "",
    description: "",
    category,
    rating: 4.5,
    image: "",
    coordinates: [lat, lng],
    city,
    nameEn: name,
    nameRu: name,
  } as CatalogLocation;
}

const FIXTURES = {
  warMuseum: catalog("war", "Belarusian State Museum of the Great Patriotic War", "Minsk", 53.8905, 27.5418),
  artMuseum: catalog("art", "National Art Museum of the Republic of Belarus", "Minsk", 53.9021, 27.5622),
  mtzTour: catalog("mtz", "MTZ Industrial Tour", "Minsk", 53.8589, 27.4483),
  brestFortress: catalog("brestf", "Brest Fortress", "Brest", 52.0833, 23.7642),
  mirCastle: catalog("mir", "Mir Castle", "Mir", 53.4517, 26.4677),
  pushcha: catalog("pushcha", "Belovezhskaya Pushcha", "Kamenyuki", 52.55, 23.85, "nature"),
  moscowHint: catalog("mos", "Moscow", "Moscow", 55.7558, 37.6173),
} as const;

interface Case {
  label: string;
  mode: Mode;
  from: ResolverInput;
  to: ResolverInput;
  date?: string | null;
  expect?: Partial<{
    isSameCity: boolean;
    actionType: string[];
    displayTitleNotMinskMinsk: true;
    displayTitleHasFrom: true;
    displayTitleHasTo: true;
    actionUrlNoGoogleSearch: true;
    actionUrlNoAttractionNames: true;
    actionUrlNoFromNameToName: true;
    carUrlHasDir: boolean; // actionUrl is a map directions route
    cardUrlNotSameBareCity: boolean; // origin != destination when both are bare city
    scheduleYandex: "train" | "bus"; // actionUrl is travel/rasp yandex
    noMissingDateLink: true;
    hasDateRequired: true;
  }>;
}

const cases: Case[] = [
  // ── CAR ──────────────────────────────────────────────────────────────────
  {
    label: "Car: same-city museum → museum (POI coords)",
    mode: "car",
    from: FIXTURES.warMuseum,
    to: FIXTURES.artMuseum,
    date: "2026-07-15",
    expect: {
      isSameCity: true,
      actionType: ["open-app"],
      displayTitleNotMinskMinsk: true,
      displayTitleHasFrom: true,
      displayTitleHasTo: true,
      actionUrlNoGoogleSearch: true,
      actionUrlNoAttractionNames: true,
      carUrlHasDir: true,
    },
  },
  {
    label: "Car: intercity Minsk → Brest Fortress",
    mode: "car",
    from: FIXTURES.artMuseum,
    to: FIXTURES.brestFortress,
    date: "2026-07-15",
    expect: {
      isSameCity: false,
      actionType: ["open-app"],
      displayTitleHasFrom: true,
      displayTitleHasTo: true,
      carUrlHasDir: true,
      actionUrlNoAttractionNames: true,
    },
  },
  // ── TRAIN ─────────────────────────────────────────────────────────────────
  {
    label: "Train: same-city museum → museum",
    mode: "train",
    from: FIXTURES.warMuseum,
    to: FIXTURES.artMuseum,
    date: "2026-07-15",
    expect: {
      isSameCity: true,
      actionType: ["local-route"],
      displayTitleNotMinskMinsk: true,
      displayTitleHasFrom: true,
      displayTitleHasTo: true,
      actionUrlNoGoogleSearch: true,
      actionUrlNoAttractionNames: true,
      actionUrlNoFromNameToName: true,
    },
  },
  {
    label: "Train: intercity Minsk → Brest Fortress",
    mode: "train",
    from: "Minsk",
    to: "Brest Fortress",
    date: "2026-07-15",
    expect: {
      isSameCity: false,
      actionType: ["train-schedule"],
      displayTitleHasFrom: true,
      displayTitleHasTo: true,
      actionUrlNoAttractionNames: true,
      actionUrlNoFromNameToName: true,
      scheduleYandex: "train",
    },
  },
  // ── BUS ──────────────────────────────────────────────────────────────────
  {
    label: "Bus: same-city museum → museum",
    mode: "bus",
    from: FIXTURES.warMuseum,
    to: FIXTURES.mtzTour,
    date: "2026-07-15",
    expect: {
      isSameCity: true,
      actionType: ["local-route"],
      displayTitleNotMinskMinsk: true,
      displayTitleHasFrom: true,
      displayTitleHasTo: true,
      actionUrlNoGoogleSearch: true,
      actionUrlNoAttractionNames: true,
      actionUrlNoFromNameToName: true,
    },
  },
  {
    label: "Bus: intercity Minsk → Mir Castle",
    mode: "bus",
    from: "Minsk",
    to: "Mir Castle",
    date: "2026-07-15",
    expect: {
      isSameCity: false,
      actionType: ["bus-schedule"],
      actionUrlNoGoogleSearch: true,
      actionUrlNoAttractionNames: true,
      actionUrlNoFromNameToName: true,
    },
  },
  // ── Missing date ─────────────────────────────────────────────────────────
  {
    label: "Missing date: train must not produce link",
    mode: "train",
    from: "Minsk",
    to: "Brest",
    date: null,
    expect: {
      actionType: ["unavailable"],
      noMissingDateLink: true,
      hasDateRequired: true,
    },
  },
  {
    label: "Missing date: bus must not produce link",
    mode: "bus",
    from: "Minsk",
    to: "Brest",
    date: null,
    expect: {
      actionType: ["unavailable"],
      noMissingDateLink: true,
      hasDateRequired: true,
    },
  },
  // ── Unknown / help ────────────────────────────────────────────────────────
  {
    label: "Unknown endpoint: bus → help fallback",
    mode: "bus",
    from: FIXTURES.brestFortress,
    to: FIXTURES.pushcha,
    date: "2026-07-15",
    expect: {
      actionType: ["bus-schedule", "help", "schedule-help", "local-route", "unavailable", "station-selection-needed"],
      actionUrlNoGoogleSearch: true,
      actionUrlNoAttractionNames: true,
    },
  },
];

let failures = 0;
let checks = 0;

for (const c of cases) {
  const action = resolveTransportSegmentAction(c.mode, c.from, c.to, date(c.date ?? null), "en");
  const fn = resolveTransportNode(c.from);
  const tn = resolveTransportNode(c.to);
  const same = isSameCity(fn, tn);
  const errors: string[] = [];
  const fail = (msg: string) => errors.push(msg);

  const e = c.expect ?? {};

  checks += 1;
  if (e.isSameCity === true && !same) fail(`expected isSameCity=true, got false`);
  if (e.isSameCity === false && same) fail(`expected isSameCity=false, got true`);
  if (e.actionType) {
    if (!e.actionType.includes(action.actionType)) {
      fail(`expected actionType in ${JSON.stringify(e.actionType)}, got "${action.actionType}"`);
    }
  }
  if (e.displayTitleNotMinskMinsk) {
    if (/^\s*Minsk\s*→\s*Minsk\s*$/i.test(action.displayTitle)) {
      fail(`displayTitle must not be "Minsk → Minsk", got: ${action.displayTitle}`);
    }
    // Generic guard: never an `X → X` title where the two sides are byte-identical.
    const [left, right] = action.displayTitle.split("→").map((s) => s.trim());
    if (left && right && left.toLowerCase() === right.toLowerCase()) {
      fail(`displayTitle collapses to identical sides: ${action.displayTitle}`);
    }
  }
  if (e.displayTitleHasFrom) {
    if (!action.displayTitle.includes(action.fromTitle ?? "")) {
      fail(`displayTitle should contain fromTitle "${action.fromTitle}", got: ${action.displayTitle}`);
    }
  }
  if (e.displayTitleHasTo) {
    if (!action.displayTitle.includes(action.toTitle ?? "")) {
      fail(`displayTitle should contain toTitle "${action.toTitle}", got: ${action.displayTitle}`);
    }
  }
  if (e.actionUrlNoGoogleSearch) {
    if (action.actionUrl && /google\.com\/search/.test(action.actionUrl)) {
      fail(`actionUrl is a Google Search link (forbidden): ${action.actionUrl}`);
    }
  }
  if (e.actionUrlNoAttractionNames) {
    // Attraction titles must NEVER appear as Yandex train/bus station params.
    // They ARE legitimate in Google Maps origin/destination (that's the point).
    if (action.actionUrl) {
      const isYandex = /travel\.yandex\.ru\/trains\/|rasp\.yandex\.by\/bus\//.test(action.actionUrl);
      if (isYandex && /(museum|castle|fortress|pushcha|industrial)/i.test(action.actionUrl)) {
        fail(`Yandex schedule URL contains raw attraction title: ${action.actionUrl}`);
      }
    }
  }
  if (e.actionUrlNoFromNameToName) {
    if (action.actionUrl && /=fromName=|fromName=|toName=/.test(action.actionUrl)) {
      fail(`actionUrl contains fromName=/toName= search params (forbidden): ${action.actionUrl}`);
    }
    if (action.actionUrl && /travel\.yandex\.ru\/trains\/search/i.test(action.actionUrl)) {
      fail(`actionUrl uses trains/search (forbidden): ${action.actionUrl}`);
    }
  }
  if (e.carUrlHasDir === true) {
    if (action.actionUrl && !/(google\.com\/maps\/dir\/|yandex\.ru\/maps\/\?)/.test(action.actionUrl)) {
      fail(`car actionUrl must be an approved map route, got: ${action.actionUrl}`);
    }
  }
  if (e.cardUrlNotSameBareCity === true && action.actionUrl) {
    const u = new URL(action.actionUrl);
    const o = u.searchParams.get("origin");
    const d = u.searchParams.get("destination");
    if (o && d && o === d && /,/.test(o) === false && /,/.test(d) === false) {
      fail(`car route is origin=${o} → destination=${d} (bare same city, forbidden)`);
    }
  }
  if (e.scheduleYandex === "train") {
    if (action.actionUrl && !/travel\.yandex\.ru\/trains\//.test(action.actionUrl)) {
      fail(`train schedule URL must be travel.yandex.ru/trains/, got: ${action.actionUrl}`);
    }
  }
  if (e.scheduleYandex === "bus") {
    if (action.actionUrl && !/rasp\.yandex\.by\/bus\//.test(action.actionUrl)) {
      fail(`bus schedule URL must be rasp.yandex.by/bus/, got: ${action.actionUrl}`);
    }
  }
  if (e.noMissingDateLink && action.actionUrl) {
    fail(`missing date must produce no actionUrl, got: ${action.actionUrl}`);
  }
  if (e.hasDateRequired && !action.dateRequired) {
    fail(`missing date must set dateRequired=true`);
  }
  // Universal: same-city train/bus → local-route, never schedule
  if ((c.mode === "train" || c.mode === "bus") && same && ["schedule", "train-schedule", "bus-schedule"].includes(action.actionType)) {
    fail(`same-city ${c.mode} must not produce a schedule link`);
  }
  // Strict action model — BUS / TRAIN must NEVER use Google Maps driving as
  // a primary action (apart from same-city local-route / car). Catches the
  // whole class of regressions described in the spec.
  if ((c.mode === "train" || c.mode === "bus") && action.actionUrl) {
    const isGoogleMapsDriving =
      /google\.com\/maps\/dir/.test(action.actionUrl) &&
      /travelmode=driving/.test(action.actionUrl);
    const allowed = ["local-route", "open-app", "map", "kiwitaxi"];
    if (isGoogleMapsDriving && !allowed.includes(action.actionType)) {
      fail(`${c.mode} actionType="${action.actionType}" uses Google Maps driving as primary: ${action.actionUrl}`);
    }
  }
  if ((c.mode === "train" || c.mode === "bus") && action.actionUrl) {
    const isGoogleMapsTransit =
      /google\.com\/maps\/dir/.test(action.actionUrl) &&
      /travelmode=transit/.test(action.actionUrl);
    if (isGoogleMapsTransit && action.actionType !== "local-route") {
      fail(`${c.mode} actionType="${action.actionType}" uses Google Maps transit as primary (only local-route allowed)`);
    }
  }
  if (action.actionUrl && /google\.com\/search/.test(action.actionUrl)) {
    fail(`actionUrl must never be a Google Search link: ${action.actionUrl}`);
  }
  if (action.actionUrl && /fromName=|toName=|\/trains\/search/i.test(action.actionUrl)) {
    fail(`actionUrl contains fromName=/toName=/trains/search: ${action.actionUrl}`);
  }

  if (errors.length) failures += errors.length;
  const status = errors.length === 0 ? "PASS" : "FAIL";
  console.log(`[${status}] ${c.label}`);
  console.log(`  from=${action.fromTitle ?? "∅"}  to=${action.toTitle ?? "∅"}  cities=${fn.city ?? "?"} → ${tn.city ?? "?"}  sameCity=${same}`);
  console.log(`  displayTitle=${JSON.stringify(action.displayTitle)}`);
  console.log(`  actionType=${action.actionType}  actionUrl=${action.actionUrl ?? "∅"}  subtitleKey=${action.displaySubtitleKey ?? "∅"}`);
  if (errors.length) for (const er of errors) console.log(`  ✗ ${er}`);
  console.log("");
}

console.log(
  failures === 0
    ? `\n✅ All ${checks} transport segment action checks passed.`
    : `\n❌ ${failures} failure(s) across ${checks} case(s).`,
);
if (failures > 0) process.exit(1);
