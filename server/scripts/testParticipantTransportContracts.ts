import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.DATABASE_URL ||= "postgresql://contract:contract@127.0.0.1:1/contract";

const policy = await import("../src/trips/participantTransport.js");

assert.equal(policy.canMutateParticipantPlan("member", "u1", "u1"), true);
assert.equal(policy.canMutateParticipantPlan("member", "u1", "u2"), false);
assert.equal(policy.canMutateParticipantPlan("organizer", "u1", "u2"), true);
assert.equal(policy.canMutateParticipantPlan("curator", "u1", "u1"), false);

const used = new Set<string>();
const styles = Array.from({ length: 8 }, (_, index) => {
  const key = policy.chooseParticipantColorKey(`membership-${index}`, used);
  used.add(key);
  return policy.participantLineStyle(key);
});
assert.equal(used.size, 8, "1..8 participants must receive distinct stable colors");
assert.equal(new Set(styles.map((style) => `${style.dashArray ?? "solid"}:${style.weight}:${style.label}`)).size, 8);

const belarusPlace = {
  label: "Минск",
  city: "Минск",
  country: "Беларусь",
  countryCode: "BY",
  coordinates: [53.9, 27.56] as [number, number],
  source: "route-stop" as const,
  sourceId: "minsk",
  verifiedAt: new Date().toISOString(),
};
const foreignPlace = { ...belarusPlace, label: "Варшава", country: "Польша", countryCode: "PL", coordinates: [52.23, 21.01] as [number, number] };
assert.equal(policy.isDomesticBelarusFlight(belarusPlace, { ...belarusPlace, coordinates: [52.1, 23.7] }), true);
assert.equal(policy.isDomesticBelarusFlight(foreignPlace, belarusPlace), false);
assert.equal(policy.participantPlanEvidenceStatus(["ready", "ready"], true), "confirmed");
assert.equal(policy.participantPlanEvidenceStatus(["ready", "ready"], false), "draft");
assert.equal(policy.participantPlanEvidenceStatus(["ready", "unavailable"], true), "unavailable");
assert.equal(policy.participantPlanStatusAt({ status: "confirmed", providerExpiresAt: "2020-01-01T00:00:00.000Z" }), "stale");
assert.equal(policy.normalizeTransportCurrency("rub"), "RUB");
assert.equal(policy.normalizeTransportCurrency("invalid"), "BYN");

const root = path.resolve(import.meta.dirname, "..", "..");
const migration = fs.readFileSync(path.join(root, "server/migrations/033_participant_transport_routes.sql"), "utf8");
for (const marker of [
  "participant_travel_plans",
  "membership_id",
  "revision INTEGER",
  "draft'', ''confirmed'', ''stale'', ''unavailable",
  "car'', ''bus'', ''train'', ''flight'', ''transit'', ''walking",
  "REFERENCES trip_members(membership_id) ON DELETE CASCADE",
]) assert.ok(migration.includes(marker), `migration missing ${marker}`);

const membershipCompatPath = path.join(root, "server/migrations/034_participant_membership_id_insert_compat.sql");
assert.ok(fs.existsSync(membershipCompatPath), "new trip members need append-only membership_id insert compatibility");
const membershipCompat = fs.readFileSync(membershipCompatPath, "utf8");
assert.match(membershipCompat, /BEFORE INSERT ON trip_members/);
assert.match(membershipCompat, /NEW\.membership_id := 'membership-' \|\| md5/);

const router = fs.readFileSync(path.join(root, "server/src/trips/routes/participantTransport.ts"), "utf8");
assert.match(router, /participant_transport_updated/);
assert.match(router, /revision/);

const service = fs.readFileSync(path.join(root, "server/src/trips/participantTransport.ts"), "utf8");
assert.match(service, /stop\.stop_type !== "attraction"/);
assert.match(service, /stop_type = 'attraction'/);

const map = fs.readFileSync(path.join(root, "client/src/components/trip-workspace/TripRouteMap.tsx"), "utf8");
for (const marker of ["participantPlans", "participantLegend", "participantTextAlternative", "type=\"checkbox\""]) {
  assert.ok(map.includes(marker), `map missing ${marker}`);
}
assert.doesNotMatch(map, /participant.*booking/i);

console.log("participant transport contracts: roles, revisions, scope, freshness, costs and accessible map layers passed");
