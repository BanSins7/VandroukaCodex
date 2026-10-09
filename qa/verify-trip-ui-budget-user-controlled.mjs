import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const locations = read("client/src/components/trip-workspace/TripLocationsView.tsx");
const locationsCss = read("client/src/components/trip-workspace/TripLocationsView.module.scss");
const nav = read("client/src/components/trip-workspace/TripWorkspaceNav.tsx");
const navCss = read("client/src/components/trip-workspace/TripWorkspaceNav.module.scss");
const budgetSync = read("server/src/trips/budgetSync.ts");
const migration = read("server/migrations/092_user_controlled_budget.sql");
const ru = JSON.parse(read("client/src/i18n/locales/ru/translation.json"));
const be = JSON.parse(read("client/src/i18n/locales/be/translation.json"));
const en = JSON.parse(read("client/src/i18n/locales/en/translation.json"));

check(
  "map summary no longer renders the top-right loading label",
  !/\{mapLoading\s*&&\s*<span>\{t\("tripWorkspace\.locations\.mapLoading"\)\}<\/span>\}/.test(locations),
);
check(
  "map loading state itself is retained",
  /mapLoadingState/.test(locations) && /tripWorkspace\.locations\.mapLoading/.test(locations),
);
check(
  "map selector uses a custom chevron shifted left",
  /BELTRIP_MAP_SWITCH_CHEVRON/.test(locationsCss) && /right:\s*18px/.test(locationsCss) && /appearance:\s*none/.test(locationsCss),
);
check("brand is BELTRIPPLANNER", /<strong>BELTRIPPLANNER<\/strong>/.test(nav) && !/<strong>BELTRIP<\/strong>/.test(nav));
check(
  "trip name is lifted and separated from nav buttons",
  /\.tripCurrentMain\s*\{[\s\S]*?margin-top:\s*-6px;[\s\S]*?margin-bottom:\s*12px;[\s\S]*?\}/.test(navCss),
);

const ruLocationCandidates = [ru?.tripWorkspace?.locations, ru?.locations].filter(Boolean);
const beLocationCandidates = [be?.tripWorkspace?.locations, be?.locations].filter(Boolean);
const enLocationCandidates = [en?.tripWorkspace?.locations, en?.locations].filter(Boolean);
check("RU price placeholders are shortened", ruLocationCandidates.some((x) => x.minPrice === "От, BYN" && x.maxPrice === "До, BYN"));
check("BE price placeholders are shortened", beLocationCandidates.some((x) => x.minPrice === "Ад, BYN" && x.maxPrice === "Да, BYN"));
check("EN price placeholders are shortened", enLocationCandidates.some((x) => x.minPrice === "From, BYN" && x.maxPrice === "To, BYN"));
check(
  "all duplicated RU location price labels are updated",
  !/"minPrice"\s*:\s*"Цена от, BYN"/.test(read("client/src/i18n/locales/ru/translation.json")) &&
    !/"maxPrice"\s*:\s*"Цена до, BYN"/.test(read("client/src/i18n/locales/ru/translation.json")),
);

const budgetGuard = /BELTRIP_USER_CONTROLLED_BUDGET[\s\S]{0,240}?return\s*;/;
check("server generated-estimate budget sync is disabled", budgetGuard.test(budgetSync));
check(
  "cleanup migration removes generated estimate rows",
  /DELETE FROM public\.budget_expenses/.test(migration) &&
    /Accommodation estimate/.test(migration) &&
    /Meals estimate/.test(migration) &&
    /Estimated route transport/.test(migration) &&
    /Miscellaneous reserve/.test(migration),
);
check(
  "cleanup migration recalculates category spent totals from remaining expenses",
  /UPDATE public\.budget_categories/.test(migration) && /SUM\(be\.amount\)/.test(migration),
);

const failed = checks.filter((x) => !x.ok);
console.log(`\nTrip UI / user-controlled budget QA: ${checks.length - failed.length}/${checks.length}`);
if (failed.length) process.exit(1);
