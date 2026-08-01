import type { DbClient } from "../db.js";

export type BudgetSplitPolicy = "equal" | "exact" | "percentage" | "individual";

export type BudgetParticipant = {
  membershipId: string;
  userId: string;
  name: string;
};

export type BudgetAllocationInput = {
  membershipId: string;
  amount?: number;
  percentage?: number;
};

export type CanonicalBudgetAllocation = BudgetParticipant & {
  amount: number;
  percentage: number | null;
};

export class BudgetAllocationError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409,
    public readonly code: string,
    message: string,
    public readonly current?: unknown
  ) {
    super(message);
  }
}

export function moneyToMinorUnits(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
    throw new BudgetAllocationError(400, "BUDGET_AMOUNT_INVALID", "Amount must be between 0 and 1,000,000");
  }
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-7) {
    throw new BudgetAllocationError(400, "BUDGET_AMOUNT_PRECISION", "Amount supports at most two decimal places");
  }
  return cents;
}

function minorUnitsToMoney(value: number): number {
  return value / 100;
}

function selectParticipants(
  participants: BudgetParticipant[],
  membershipIds: string[]
): BudgetParticipant[] {
  const byMembership = new Map(participants.map((participant) => [participant.membershipId, participant]));
  const unique = [...new Set(membershipIds)];
  if (unique.length === 0 || unique.length > 8) {
    throw new BudgetAllocationError(400, "BUDGET_PARTICIPANTS_INVALID", "Choose between one and eight participants");
  }
  const selected = unique.map((membershipId) => byMembership.get(membershipId));
  if (selected.some((participant) => !participant)) {
    throw new BudgetAllocationError(400, "BUDGET_PARTICIPANT_NOT_FOUND", "Allocation participant is not an active trip member");
  }
  return selected as BudgetParticipant[];
}

export function calculateBudgetAllocations(input: {
  amount: number;
  splitPolicy: BudgetSplitPolicy;
  participants: BudgetParticipant[];
  membershipIds?: string[];
  allocations?: BudgetAllocationInput[];
}): CanonicalBudgetAllocation[] {
  const totalMinor = moneyToMinorUnits(input.amount);
  const requestedIds = input.allocations?.map((entry) => entry.membershipId)
    ?? input.membershipIds
    ?? [];
  const selected = selectParticipants(input.participants, requestedIds);

  if (input.splitPolicy === "individual" && selected.length !== 1) {
    throw new BudgetAllocationError(400, "BUDGET_INDIVIDUAL_ONE", "Individual split requires exactly one participant");
  }

  if (input.splitPolicy === "equal" || input.splitPolicy === "individual") {
    const base = Math.floor(totalMinor / selected.length);
    const remainder = totalMinor - base * selected.length;
    return selected.map((participant, index) => ({
      ...participant,
      amount: minorUnitsToMoney(base + (index < remainder ? 1 : 0)),
      percentage: input.splitPolicy === "equal"
        ? Math.round((100 / selected.length) * 10_000) / 10_000
        : 100,
    }));
  }

  const entryByMembership = new Map(
    (input.allocations ?? []).map((entry) => [entry.membershipId, entry])
  );

  if (input.splitPolicy === "exact") {
    const exact = selected.map((participant) => {
      const entry = entryByMembership.get(participant.membershipId);
      if (entry?.amount === undefined) {
        throw new BudgetAllocationError(400, "BUDGET_EXACT_REQUIRED", "Every exact allocation needs an amount");
      }
      return { participant, minor: moneyToMinorUnits(entry.amount) };
    });
    if (exact.reduce((sum, item) => sum + item.minor, 0) !== totalMinor) {
      throw new BudgetAllocationError(400, "BUDGET_ALLOCATION_SUM", "Exact allocations must equal the expense amount");
    }
    return exact.map(({ participant, minor }) => ({
      ...participant,
      amount: minorUnitsToMoney(minor),
      percentage: totalMinor === 0 ? 0 : Math.round((minor / totalMinor) * 1_000_000) / 10_000,
    }));
  }

  const percentageItems = selected.map((participant) => {
    const percentage = entryByMembership.get(participant.membershipId)?.percentage;
    if (percentage === undefined || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      throw new BudgetAllocationError(400, "BUDGET_PERCENTAGE_INVALID", "Every percentage allocation must be between 0 and 100");
    }
    const basisPoints = Math.round(percentage * 100);
    if (Math.abs(percentage * 100 - basisPoints) > 1e-7) {
      throw new BudgetAllocationError(400, "BUDGET_PERCENTAGE_PRECISION", "Percentages support at most two decimal places");
    }
    return { participant, percentage, basisPoints };
  });
  if (percentageItems.reduce((sum, item) => sum + item.basisPoints, 0) !== 10_000) {
    throw new BudgetAllocationError(400, "BUDGET_PERCENTAGE_TOTAL", "Percentages must total exactly 100");
  }

  const shares = percentageItems.map((item) => {
    const raw = totalMinor * item.basisPoints;
    return {
      ...item,
      minor: Math.floor(raw / 10_000),
      remainder: raw % 10_000,
    };
  });
  let remaining = totalMinor - shares.reduce((sum, item) => sum + item.minor, 0);
  const order = [...shares].sort(
    (a, b) => b.remainder - a.remainder || a.participant.membershipId.localeCompare(b.participant.membershipId)
  );
  for (let index = 0; remaining > 0; index += 1, remaining -= 1) {
    order[index % order.length]!.minor += 1;
  }
  return shares.map((item) => ({
    ...item.participant,
    amount: minorUnitsToMoney(item.minor),
    percentage: item.percentage,
  }));
}

export async function loadBudgetParticipantsInTx(
  client: DbClient,
  tripId: string,
  lock = false
): Promise<BudgetParticipant[]> {
  const result = await client.query<{ membership_id: string; user_id: string; name: string }>(
    `SELECT tm.membership_id, tm.user_id::text,
            COALESCE(NULLIF(u.name, ''), 'Traveler') AS name
     FROM trip_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.trip_id = $1
     ORDER BY CASE WHEN tm.role = 'organizer' THEN 0 ELSE 1 END, tm.joined_at ASC
     ${lock ? "FOR SHARE OF tm" : ""}`,
    [tripId]
  );
  return result.rows.map((row) => ({
    membershipId: row.membership_id,
    userId: row.user_id,
    name: row.name,
  }));
}

export async function replaceBudgetAllocationsInTx(
  client: DbClient,
  input: {
    tripId: string;
    expenseId: string;
    amount: number;
    splitPolicy: BudgetSplitPolicy;
    membershipIds?: string[];
    allocations?: BudgetAllocationInput[];
  }
): Promise<CanonicalBudgetAllocation[]> {
  const participants = await loadBudgetParticipantsInTx(client, input.tripId, true);
  const allocations = calculateBudgetAllocations({ ...input, participants });
  await client.query("DELETE FROM budget_expense_allocations WHERE expense_id = $1 AND trip_id = $2", [
    input.expenseId,
    input.tripId,
  ]);
  for (const allocation of allocations) {
    await client.query(
      `INSERT INTO budget_expense_allocations (
         expense_id, trip_id, membership_id, participant_user_id,
         participant_name_snapshot, amount, percentage
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.expenseId,
        input.tripId,
        allocation.membershipId,
        allocation.userId,
        allocation.name,
        allocation.amount,
        allocation.percentage,
      ]
    );
  }
  return allocations;
}

export async function ensureBudgetAllocationsInTx(client: DbClient, tripId: string): Promise<void> {
  const participants = await loadBudgetParticipantsInTx(client, tripId, true);
  const byUser = new Map(participants.map((participant) => [participant.userId, participant]));
  const expenses = await client.query<{
    id: string;
    amount: string;
    paid_by: string;
    split_with: unknown[];
    split_policy: BudgetSplitPolicy;
  }>(
    `SELECT e.id, e.amount, e.paid_by::text, e.split_with, e.split_policy
     FROM budget_expenses e
     WHERE e.trip_id = $1
       AND NOT EXISTS (
         SELECT 1 FROM budget_expense_allocations a WHERE a.expense_id = e.id
       )
     FOR UPDATE OF e`,
    [tripId]
  );
  for (const expense of expenses.rows) {
    const userIds = expense.split_with.length > 0
      ? expense.split_with.map(String)
      : [expense.paid_by];
    const selected = [...new Set(userIds)].flatMap((userId) => {
      const participant = byUser.get(userId);
      return participant ? [participant.membershipId] : [];
    });
    if (selected.length === 0) continue;
    const policy = expense.split_policy === "individual" && selected.length !== 1
      ? "equal"
      : expense.split_policy;
    await replaceBudgetAllocationsInTx(client, {
      tripId,
      expenseId: expense.id,
      amount: Number(expense.amount),
      splitPolicy: policy === "exact" || policy === "percentage" ? "equal" : policy,
      membershipIds: selected,
    });
  }
}
