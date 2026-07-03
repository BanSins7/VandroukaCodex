// Verification of the validated Kiwitaxi transfer builder.
// Run with: npx tsx scripts/verify-kiwitaxi-builder.ts
//
// Covers the spec's required test cases:
//   1. MTZ Industrial Tour -> Trostents Memorial Complex   (same-city)         -> "map"
//   2. Minsk National Airport -> Minsk city/hotel          (airport)           -> "kiwitaxi"
//   3. Minsk -> Brest                                        (intercity city)    -> "kiwitaxi"
//   4. Moscow -> Minsk                                        (external start)    -> "kiwitaxi"
//   5. Bare attraction w/o city + unknown dest              (low confidence)    -> "help"
//   6. Empty both                                            (missing data)      -> "unavailable"
//
// Asserts: NO generated URL of the form  kiwitaxi.com/.../search?from=...&to=...

import { buildKiwitaxiTransferAction } from "@/lib/kiwitaxiTransfer";
import { generateTransferBookingUrl } from "@/lib/bookingUrls";

type CaseDef = {
  name: string;
  from: unknown;
  to: unknown;
  expectType: "kiwitaxi" | "map" | "help" | "unavailable";
  expectUrlContains?: string; // url MUST contain this substring (if set)
  expectUrlMustNotContain?: string[]; // url MUST NOT contain any of these
};

const CASES: CaseDef[] = [
  {
    name: "MTZ Industrial Tour -> Trostents Memorial Complex (same-city Minsk)",
    from: { label: "MTZ Industrial Tour", city: "Minsk" },
    to: { label: "Trostents Memorial Complex", city: "Minsk" },
    expectType: "map",
    expectUrlContains: "google.com/maps/dir",
    expectUrlMustNotContain: ["kiwitaxi.com", "from=", "to=", "search?"],
  },
  {
    name: "Minsk National Airport -> Minsk city (airport -> city)",
    from: "Minsk National Airport",
    to: { label: "Minsk city centre hotel", city: "Minsk" },
    // Airport is detected by name token; to-side is Minsk. The builder
    // returns "kiwitaxi" (no same-city collapse because from-city is
    // undefined). The URL is the generic landing page (no fake from/to).
    expectType: "kiwitaxi",
    expectUrlContains: "kiwitaxi.com",
    expectUrlMustNotContain: ["search?", "from=", "to=", "/transfers/", "-to-"],
  },
  {
    name: "Minsk Airport (IATA MSQ) -> Minsk hotel (city-resolved)",
    from: "MSQ",
    to: { label: "Hotel in Minsk", city: "Minsk" },
    expectType: "kiwitaxi",
    expectUrlContains: "kiwitaxi.com",
    expectUrlMustNotContain: ["search?", "from=", "to=", "/transfers/"],
  },
  {
    name: "Minsk -> Brest (intercity city-to-city)",
    from: { city: "Minsk" },
    to: { city: "Brest" },
    expectType: "kiwitaxi",
    expectUrlContains: "kiwitaxi.com",
    expectUrlMustNotContain: ["search?", "from=", "to=", "minsk-to-brest", "/transfers/"],
  },
  {
    name: "Moscow -> Minsk (external start Russia -> Belarus)",
    from: { city: "Moscow" },
    to: { city: "Minsk" },
    expectType: "kiwitaxi",
    expectUrlContains: "kiwitaxi.com",
    expectUrlMustNotContain: ["search?", "from=", "to=", "moscow-to-minsk"],
  },
  {
    name: "Bare attraction w/o city + unknown destination (low confidence)",
    from: { label: "Some Random Attraction Title" },
    to: { label: "Other Random Spot" },
    expectType: "help",
    expectUrlMustNotContain: ["kiwitaxi.com"],
  },
  {
    name: "Empty both endpoints (missing data)",
    from: "",
    to: "",
    expectType: "unavailable",
    expectUrlMustNotContain: ["kiwitaxi.com"],
  },
  {
    name: "Stray attraction title passed as strings (the original broken case)",
    from: "MTZ Industrial Tour",
    to: "Trostents Memorial Complex",
    // resolver maps MTZ -> Minsk; Trostents is unknown → low confidence → help
    expectType: "help",
    expectUrlMustNotContain: ["kiwitaxi.com"],
  },
];

let pass = 0;
let fail = 0;
const failures: string[] = [];

for (const c of CASES) {
  const action = buildKiwitaxiTransferAction(c.from, c.to, "en");
  const okType = action.actionType === c.expectType;
  let okUrlContain = true;
  if (c.expectUrlContains) {
    okUrlContain = Boolean(action.actionUrl && action.actionUrl.includes(c.expectUrlContains));
  }
  let okUrlMustNot = true;
  if (c.expectUrlMustNotContain) {
    for (const bad of c.expectUrlMustNotContain) {
      if (action.actionUrl && action.actionUrl.includes(bad)) {
        okUrlMustNot = false;
        break;
      }
    }
  }
  const ok = okType && okUrlContain && okUrlMustNot;
  if (ok) {
    pass += 1;
    console.log(`PASS  ${c.name}  ->  ${action.actionType}  url=${action.actionUrl ?? "<null>"}`);
  } else {
    fail += 1;
    failures.push(c.name);
    console.error(`FAIL  ${c.name}`);
    console.error(`        expected type=${c.expectType} got=${action.actionType}`);
    console.error(`        expected url include=${c.expectUrlContains ?? "<any>"}, must-not=${JSON.stringify(c.expectUrlMustNotContain ?? [])}`);
    console.error(`        got url=${action.actionUrl ?? "<null>"}`);
    console.error(`        warning=${action.warningKey ?? "<none>"} / ${action.warningFallback ?? "<none>"}`);
    console.error(`        fromResolved.confidence=${action.fromResolved.confidence} city=${action.fromResolved.city ?? "<none>"} canUse=${action.fromResolved.canUseForKiwitaxi}`);
    console.error(`        toResolved.confidence=${action.toResolved.confidence} city=${action.toResolved.city ?? "<none>"} canUse=${action.toResolved.canUseForKiwitaxi}`);
  }
}

// Also: verify the public helper generateTransferBookingUrl never returns
// the broken format for any combination of plausible from/to strings.
console.log("\n-- generateTransferBookingUrl sanity --");
const helperCases = [
  { from: "Minsk Airport", to: "Minsk city centre", locale: "en" },
  { from: "Minsk", to: "Brest", locale: "ru" },
  { from: "MTZ Industrial Tour", to: "Trostents Memorial Complex", locale: "en" },
  { from: "", to: "", locale: "en" },
];
for (const h of helperCases) {
  const url = generateTransferBookingUrl(h);
  const bad = url && (url.includes("/search?") || url.includes("from=") || url.includes("to="));
  if (bad) {
    fail += 1;
    failures.push(`generateTransferBookingUrl(${JSON.stringify(h)}) returned unsafe url: ${url}`);
    console.error(`FAIL  helper returned unsafe url: ${url}`);
  } else {
    pass += 1;
    console.log(`PASS  helper ${JSON.stringify(h)} -> ${url ?? "<null>"}`);
  }
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.error("FAILURES:");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
process.exit(0);
