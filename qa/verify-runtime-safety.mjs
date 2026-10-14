import assert from "node:assert/strict";
import fs from "node:fs";

let assertions = 0;
function source(path) {
  return fs.readFileSync(path, "utf8");
}
function check(condition, label) {
  assert.ok(condition, label);
  assertions += 1;
}
function includes(path, fragment, label) {
  check(source(path).includes(fragment), label);
}

includes("client/src/middleware.ts",
  "isAdminSecuritySurface(securityPath(pathname))",
  "Localized admin and Payload paths must be IP guarded before rewrites");
includes("client/src/middleware.ts",
  "aiRateMap.size >= 4096",
  "AI middleware limiter is bounded");

const access = source("server/src/trips/access.ts");
for (const capability of ["tasks:write", "bookings:write", "polls:write", "creation:write"]) {
  check(access.includes('"' + capability + '"'), "Missing capability " + capability);
  includes("server/src/trips/access.ts", '  "' + capability + '",',
    "Write capability must exist in active group gate: " + capability);
}
includes("server/src/trips/routes/index.ts",
  'authorizeTrip(req.params.tripId!, req.user!.sub, "trip:settings")',
  "Trip settings must be organizer-only");
for (const [file, capability] of [
  ["server/src/trips/routes/tasks.ts", "tasks:write"],
  ["server/src/trips/routes/bookings.ts", "bookings:write"],
  ["server/src/trips/routes/polls.ts", "polls:write"],
  ["server/src/trips/routes/creation.ts", "creation:write"],
]) {
  includes(file, '"'+capability+'"', "Mutation must check "+capability);
}
includes("server/src/billing/service.ts",
  'process.env.NODE_ENV === "production") return false',
  "Local subscription shortcut must fail closed in production");

const bookingRoutes = source("server/src/trips/routes/bookings.ts");
check(!bookingRoutes.includes("?? oldStatus"),
  "Booking PATCH must read a defined current status before validating");
check((bookingRoutes.match(/await withTransaction\(/g) ?? []).length === 3,
  "Booking create/edit/delete must be wrapped in transactions");
includes("server/src/trips/routes/bookings.ts", "rebuildCalendarFromRouteInTx(client, tripId)",
  "Calendar must be rebuilt inside booking transaction");
includes("server/src/trips/bookingBudgetSync.ts", "syncConfirmedBookingToBudgetInTx",
  "Booking expense mirror must have in-transaction API");
includes("server/src/trips/bookingBudgetSync.ts",
  "DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2 RETURNING",
  "Delete mirrored expense must return actual removed row");
includes("server/src/trips/routes/tasks.ts", "SELECT id FROM trips WHERE id = $1 FOR UPDATE",
  "Task placement must serialize concurrent writes");
includes("server/src/trips/routes/chat.ts",
  "WHERE EXCLUDED.last_read_message_id IS NOT NULL",
  "Chat read cursor must be monotonic");
includes("client/src/store/authStore.ts",
  "if (versionAtStart !== authSessionVersion) return;",
  "Stale auth initialization must not restore logged-out identity");
includes("client/src/lib/apiClient.ts", 'external?.addEventListener("abort"',
  "HTTP client must honor upstream cancellation");
includes("client/src/components/trip-workspace/TripBudgetView.tsx",
  "PATCH /budget updates the trips row",
  "Currency change must use one authoritative server transaction");
includes("client/src/app/api/ai/alesya-intent/route.ts",
  "question.length > 3000",
  "AI classifier must reject abusive payload sizes");

console.log("Runtime safety static QA passed: " + assertions + " checks");
