/** Pure rules of a saved route and of trip dates. Needs no database. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { routeGraphIssues } from "../src/trips/routeGraphValidation.js";

// The mapper module opens a lazy pool, so it only needs an address. Nothing connects to it.
process.env.DATABASE_URL ??= "postgresql://unused:unused@127.0.0.1:1/unused";
const { tripCalendarDay } = await import("../src/trips/mapper.js");

if (process.env.PRINT_CALENDAR_DAY) {
  process.stdout.write(tripCalendarDay(new Date(2026, 10, 6)) ?? "");
  process.exit(0);
}

const cases: Array<[string, unknown[], unknown[], number]> = [
  ["empty route", [], [], 0],
  ["single stop", [{ id: "a" }], [], 0],
  ["connected route", [{ id: "a" }, { id: "b" }], [{ fromStopId: "a", toStopId: "b" }], 0],
  ["snake case endpoints", [{ id: "a" }, { id: "b" }], [{ from_stop_id: "a", to_stop_id: "b" }], 0],
  ["implicit stop ids", [{}, {}], [{ fromStopId: "stop-0", toStopId: "stop-1" }], 0],
  ["unknown first stop", [{ id: "a" }], [{ fromStopId: "foreign-id", toStopId: "a" }], 1],
  ["unknown last stop", [{ id: "a" }], [{ fromStopId: "a", toStopId: "foreign-id" }], 1],
  ["both endpoints missing", [{ id: "a" }], [{}], 2],
  ["duplicate stop ids", [{ id: "a" }, { id: "a" }], [], 1],
  ["explicit id equal to an implicit one", [{ id: "stop-1" }, {}], [], 1],
  ["blank stop id", [{ id: "" }], [], 1],
];
for (const [name, stops, legs, expected] of cases) {
  const issues = routeGraphIssues({ stops, legs } as Parameters<typeof routeGraphIssues>[0]);
  assert.equal(issues.length, expected, name);
}

assert.equal(tripCalendarDay("2026-11-06"), "2026-11-06");
assert.equal(tripCalendarDay("2026-11-06T00:00:00.000Z"), "2026-11-06");
assert.equal(tripCalendarDay(null), null);
assert.equal(tripCalendarDay("invalid"), null);
// PostgreSQL DATE arrives as a local midnight: the day must not move in any server time zone.
for (const TZ of ["UTC", "Europe/Minsk", "America/Los_Angeles", "Pacific/Auckland"]) {
  const output = execFileSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url)], {
    encoding: "utf8",
    env: { ...process.env, TZ, PRINT_CALENDAR_DAY: "1" },
  });
  assert.equal(output, "2026-11-06", TZ);
}
console.log(`Route contracts passed: ${cases.length} route graphs, trip dates in 4 time zones.`);
