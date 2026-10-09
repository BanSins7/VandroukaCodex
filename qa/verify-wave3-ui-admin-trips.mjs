import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const read = (name) => readFileSync(path.join(root, name), "utf8");
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS ${name}`);
}

const serverRequire = createRequire(path.join(root, "server/package.json"));
const ts = serverRequire("typescript");
function compile(code) {
  return ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
}
const tripList = { exports: {} };
vm.runInNewContext(compile(read("client/src/lib/tripList.ts")), tripList);
const { isTripListedInDashboard, findIncompleteOnboardingDraft, isOnboardingCreationState } = tripList.exports;
const draftState = { onboardingCompleted: false, step: "dates", tripType: "solo" };
const completed = { onboardingCompleted: true, step: "placeholder", tripType: "solo" };
const legacy = { step: "dates", tripType: "solo" };
const trip = (id, creationState, extra = {}) => ({ id, name: id, updatedAt: "2026-10-09T14:00:00Z", creationState, ...extra });

test("an explicitly unfinished draft remains off the public My Trips list after dates are entered", () => {
  assert.equal(isTripListedInDashboard(trip("draft", draftState, { startDate: "2026-11-05" })), false);
});
test("a completed CMS-edited trip is listed, not reused as a wizard draft", () => {
  const original = trip("renamed-moscow", completed, { name: "Москва", startDate: "2026-11-05" });
  assert.equal(isTripListedInDashboard(original), true);
  assert.equal(findIncompleteOnboardingDraft([original]), undefined);
});
test("legacy trips without an explicit draft marker are never silently appropriated", () => {
  const original = trip("legacy", legacy, { name: "Москва", startDate: "2026-11-05" });
  assert.equal(isOnboardingCreationState(original.creationState), false);
  assert.equal(findIncompleteOnboardingDraft([original]), undefined);
});
test("only an explicit, unfinished draft may be resumed", () => {
  const existing = trip("edited-existing", completed);
  const draft = trip("new-draft", draftState);
  assert.equal(findIncompleteOnboardingDraft([existing, draft]).id, "new-draft");
});

const mapper = read("server/src/trips/mapper.ts");
const begin = mapper.indexOf("/** PostgreSQL DATE is a calendar day;");
const finish = mapper.indexOf("export function tripToApi", begin);
assert.ok(begin >= 0 && finish > begin);
const calendarSource = compile(mapper.slice(begin, finish));
const calendarMod = { exports: {} };
vm.runInNewContext(calendarSource, calendarMod);
const { tripCalendarDay } = calendarMod.exports;
test("trip date mapper preserves exact YYYY-MM-DD and null values", () => {
  assert.equal(tripCalendarDay("2026-11-06"), "2026-11-06");
  assert.equal(tripCalendarDay("2026-12-19"), "2026-12-19");
  assert.equal(tripCalendarDay(null), null);
  assert.equal(tripCalendarDay("invalid"), null);
});
test("PostgreSQL DATE objects serialize identically in several server timezones", () => {
  for (const timezone of ["UTC", "Europe/Minsk", "Europe/Amsterdam", "America/Los_Angeles", "Pacific/Auckland"]) {
    const evalText = `const exports={};${calendarSource};process.stdout.write(exports.tripCalendarDay(new Date(2026,10,6)))`;
    const output = execFileSync(process.execPath, ["-e", evalText], {
      encoding: "utf8", env: { ...process.env, TZ: timezone }, timeout: 10000,
    });
    assert.equal(output, "2026-11-06", timezone);
  }
});
test("server returns calendar-only values, not Date objects that JSON shifts", () => {
  assert.match(mapper, /start_date: tripCalendarDay\(row.start_date\)/);
  assert.match(mapper, /end_date: tripCalendarDay\(row.end_date\)/);
});
const browser = read("client/src/payload/components/ResourceBrowser.tsx");
const adminList = read("client/src/admin/resources.ts");
const adminUpdate = read("client/src/app/api/admin/operations/trips/[id]/route.ts");
const adminDetails = read("client/src/app/api/admin/resources/trips/[id]/route.ts");
test("CMS uses one native admin chrome for custom pages", () => {
  for (const view of ["AdminDashboardView", "AdminDataView", "AdminAccountView"]) {
    const file = read(`client/src/payload/components/${view}.tsx`);
    assert.doesNotMatch(file, /DefaultTemplate|RootLayout/);
  }
  assert.match(read("client/src/app/(payload)/layout.tsx"), /RootLayout/);
});
test("My Trips cards have fixed sizes and truncated full-title tooltip", () => {
  const styles = read("client/src/screens/PersonalSessionPage.module.scss");
  assert.match(styles, /\.createCard,\s*\.tripCard\s*\{\s*height:\s*260px/);
  assert.match(styles, /-webkit-line-clamp:\s*4/);
  assert.match(read("client/src/screens/PersonalSessionPage.tsx"), /<h2 title=\{trip.name\}>/);
});
test("trip JSON action keeps its JSON data viewer", () => {
  assert.match(browser, /onClick=\{\(\) => openTrip\(id\)\}>JSON<\/button>/);
  assert.match(browser, /setDetails\(\{ title: "Полная карточка поездки", data: payload \}\)/);
});
test("Finished is presentation-only for trip member status; database remains ready", () => {
  assert.match(browser, /resource === "members" && column === "status" && raw === "ready" \? "Finished"/);
  assert.match(adminList, /m\.status/);
  assert.doesNotMatch(adminList, /Finished/);
});
test("CMS dates are read as PostgreSQL calendar days rather than timestamps", () => {
  assert.match(adminList, /to_char\(t.start_date::date, 'YYYY-MM-DD'\) AS start_date/);
  assert.match(adminList, /to_char\(t.end_date::date, 'YYYY-MM-DD'\) AS end_date/);
  assert.match(adminDetails, /to_char\(t.start_date::date, 'YYYY-MM-DD'\) AS start_date/);
  assert.match(adminUpdate, /to_char\(start_date::date, 'YYYY-MM-DD'\) AS start_date/);
  assert.match(browser, /startDate: adminTripDate\(row.start_date\)/);
});
test("CMS edit validates actual calendar dates and writes date-typed params", () => {
  assert.match(adminUpdate, /getUTCDate\(\) === day/);
  assert.match(adminUpdate, /start_date=\$2::date, end_date=\$3::date/);
});
test("opening a new wizard cannot reappropriate an existing completed trip", () => {
  const wizard = read("client/src/onboarding/OnboardingFlow.tsx");
  assert.match(wizard, /if \(!isOnboardingCreationState\(serverCreation\)\)/);
  assert.match(wizard, /onboardingCompleted: false,/);
  assert.match(wizard, /isCompletingRef.current && !options\?\.completing/);
});
console.log(`Wave 3 UI/admin/trips regression: ${passed}/${passed} passed`);
