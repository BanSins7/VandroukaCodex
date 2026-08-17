import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

process.env.DATABASE_URL ??= "postgresql://contract:contract@127.0.0.1:1/contract";

const { AI_GUIDE_USER_ID } = await import("../src/constants/aiGuide.js");
const {
  ActivitySelectionError,
  assertActivityAssignmentMutationScope,
  assertActivityCreateScope,
  assertActivityDeleteScope,
  assertActivitySharedMetadataMutationScope,
  resolveActivityAttribution,
} = await import("../src/trips/activitySelections.js");
const { perParticipantEntryFeeTotal } = await import("../src/trips/budgetSync.js");
const {
  BudgetAllocationError,
  calculateBudgetAllocations,
  moneyToMinorUnits,
} = await import("../src/trips/budgetAllocations.js");

const actorId = "11111111-1111-4111-8111-111111111111";
for (const source of ["manual", "onboarding", "import"] as const) {
  assert.deepEqual(resolveActivityAttribution(actorId, source), {
    addedBy: actorId,
    actorKind: "user",
  });
}
assert.deepEqual(resolveActivityAttribution(actorId, "alesya"), {
  addedBy: AI_GUIDE_USER_ID,
  actorKind: "system",
});

// A normal participant may mutate only their own membership assignment.
assert.doesNotThrow(() => assertActivityCreateScope({
  actorRole: "member",
  actorMembershipId: "membership-a",
  assignedMembershipIds: ["membership-a"],
}));
assert.throws(
  () => assertActivityCreateScope({
    actorRole: "member",
    actorMembershipId: "membership-a",
    assignedMembershipIds: ["membership-b"],
  }),
  (error) => error instanceof ActivitySelectionError && error.code === "ACTIVITY_ASSIGNMENT_FORBIDDEN"
);
assert.doesNotThrow(() => assertActivityAssignmentMutationScope({
  actorRole: "member",
  actorMembershipId: "membership-a",
  currentMembershipIds: ["membership-b"],
  nextMembershipIds: ["membership-a", "membership-b"],
}));
assert.throws(
  () => assertActivityAssignmentMutationScope({
    actorRole: "member",
    actorMembershipId: "membership-a",
    currentMembershipIds: ["membership-a", "membership-b"],
    nextMembershipIds: ["membership-a"],
  }),
  (error) => error instanceof ActivitySelectionError && error.code === "ACTIVITY_ASSIGNMENT_FORBIDDEN"
);
assert.doesNotThrow(() => assertActivityDeleteScope({
  actorRole: "member",
  actorMembershipId: "membership-a",
  assignedMembershipIds: ["membership-a"],
  addedBy: actorId,
  actorUserId: actorId,
}));
assert.throws(
  () => assertActivityDeleteScope({
    actorRole: "member",
    actorMembershipId: "membership-a",
    assignedMembershipIds: ["membership-a", "membership-b"],
    addedBy: actorId,
    actorUserId: actorId,
  }),
  (error) => error instanceof ActivitySelectionError && error.code === "ACTIVITY_DELETE_FORBIDDEN"
);
assert.throws(
  () => assertActivitySharedMetadataMutationScope({
    actorRole: "member",
    statusProvided: false,
    dayProvided: true,
    startTimeProvided: false,
  }),
  (error) => error instanceof ActivitySelectionError && error.code === "ACTIVITY_SCHEDULE_FORBIDDEN"
);
assert.doesNotThrow(() => assertActivitySharedMetadataMutationScope({
  actorRole: "member",
  statusProvided: false,
  dayProvided: false,
  startTimeProvided: false,
}));

// Catalog entry_fee is a per-person price: two participants choosing a 20 BYN
// ticket produce a 40 BYN ledger row so each allocation stays 20 BYN.
assert.equal(perParticipantEntryFeeTotal(20, 2), 40);
assert.equal(perParticipantEntryFeeTotal(12.345, 3), 37.04);

const participants = [
  { membershipId: "membership-a", userId: "user-a", name: "A" },
  { membershipId: "membership-b", userId: "user-b", name: "B" },
  { membershipId: "membership-c", userId: "user-c", name: "C" },
];

const equal = calculateBudgetAllocations({
  amount: 100,
  splitPolicy: "equal",
  participants,
  membershipIds: participants.map((participant) => participant.membershipId),
});
assert.deepEqual(equal.map((allocation) => allocation.amount), [33.34, 33.33, 33.33]);
assert.equal(moneyToMinorUnits(equal.reduce((sum, allocation) => sum + allocation.amount, 0)), 10_000);

const exact = calculateBudgetAllocations({
  amount: 25.55,
  splitPolicy: "exact",
  participants,
  allocations: [
    { membershipId: "membership-a", amount: 10.11 },
    { membershipId: "membership-b", amount: 15.44 },
  ],
});
assert.deepEqual(exact.map((allocation) => allocation.amount), [10.11, 15.44]);

const percentage = calculateBudgetAllocations({
  amount: 10,
  splitPolicy: "percentage",
  participants,
  allocations: [
    { membershipId: "membership-a", percentage: 33.33 },
    { membershipId: "membership-b", percentage: 33.33 },
    { membershipId: "membership-c", percentage: 33.34 },
  ],
});
assert.equal(moneyToMinorUnits(percentage.reduce((sum, allocation) => sum + allocation.amount, 0)), 1_000);
assert.deepEqual(percentage.map((allocation) => allocation.amount), [3.33, 3.33, 3.34]);

const individual = calculateBudgetAllocations({
  amount: 7.25,
  splitPolicy: "individual",
  participants,
  membershipIds: ["membership-b"],
});
assert.deepEqual(individual.map((allocation) => allocation.amount), [7.25]);

assert.throws(
  () => calculateBudgetAllocations({
    amount: 10,
    splitPolicy: "exact",
    participants,
    allocations: [
      { membershipId: "membership-a", amount: 4 },
      { membershipId: "membership-b", amount: 5 },
    ],
  }),
  (error) => error instanceof BudgetAllocationError && error.code === "BUDGET_ALLOCATION_SUM"
);
assert.throws(
  () => calculateBudgetAllocations({
    amount: 10,
    splitPolicy: "percentage",
    participants,
    allocations: [
      { membershipId: "membership-a", percentage: 50 },
      { membershipId: "membership-b", percentage: 49.99 },
    ],
  }),
  (error) => error instanceof BudgetAllocationError && error.code === "BUDGET_PERCENTAGE_TOTAL"
);
assert.throws(
  () => moneyToMinorUnits(1.001),
  (error) => error instanceof BudgetAllocationError && error.code === "BUDGET_AMOUNT_PRECISION"
);

const activityMigration = await readFile(
  new URL("../migrations/037_activity_selection_attribution.sql", import.meta.url),
  "utf8"
);
for (const marker of [
  "trip_location_selection_audit",
  "added_by_kind",
  "source TEXT",
  "revision INTEGER",
  "ensure_trip_location_selection_metadata_037",
]) {
  assert.ok(activityMigration.includes(marker), `activity attribution migration missing ${marker}`);
}

const budgetMigration = await readFile(
  new URL("../migrations/038_individual_budget_allocations.sql", import.meta.url),
  "utf8"
);
for (const marker of [
  "budget_expense_allocations",
  "participant_name_snapshot",
  "normalized_amount_byn",
  "budget_expense_audit",
  "source_kind",
]) {
  assert.ok(budgetMigration.includes(marker), `budget allocation migration missing ${marker}`);
}

console.log("activity/budget contracts: participant isolation, per-person fees, audit markers, exact splits and rounding passed");
