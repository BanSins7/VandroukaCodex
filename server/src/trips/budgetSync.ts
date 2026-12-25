import { query, queryOne } from "../db.js";
import type { TripRow } from "../db/types.js";
import { conversionStamp, convertCurrency } from "../lib/currency.js";
import { parseCreationState, type TripCreationState } from "./creationState.js";

const ENTRY_FEE_CURRENCY = "BYN";

const ALLOCATION_TO_CATEGORY: Record<keyof TripCreationState["budgetAllocation"], string> = {
  transport: "transport",
  stay: "accommodation",
  food: "food",
  fun: "activities",
};

export function resolveTripBudgetCurrency(trip: TripRow): string {
  // The persisted trip currency is the source of truth. USD used to be treated
  // as a sentinel/default and silently replaced with the wizard currency,
  // which made switching BYN -> USD snap back to BYN on the next budget load.
  if (trip.currency) return trip.currency;
  const creationState = parseCreationState(trip.creation_state_json);
  return creationState?.budgetCurrency ?? "BYN";
}

export function categoryLimitsFromAllocation(
  totalBudget: number,
  allocation: TripCreationState["budgetAllocation"]
): Record<string, number> {
  if (totalBudget <= 0) return {};

  const keys = Object.keys(ALLOCATION_TO_CATEGORY) as Array<keyof typeof ALLOCATION_TO_CATEGORY>;
  const limits: Record<string, number> = {};
  keys.forEach((key) => {
    const categoryId = ALLOCATION_TO_CATEGORY[key];
    const raw = Math.floor((totalBudget * allocation[key]) / 100);
    limits[categoryId] = Math.max(0, raw);
  });

  return limits;
}

function locationBudgetCategory(category: string, sourceCategory: string | null): string {
  const normalized = `${sourceCategory ?? ""} ${category}`.toLowerCase();
  if (
    normalized.includes("food") ||
    normalized.includes("restaurant") ||
    normalized.includes("cafe") ||
    normalized.includes("market")
  ) {
    return "food";
  }
  return "activities";
}

/**
 * The trip is part of the id, because several trips can visit one paid place.
 * Rows written before that carry `route-fee-<place>` and keep their id.
 */
export function routeFeeExpenseId(tripId: string, catalogLocationId: string): string {
  return `route-fee-${tripId}-${catalogLocationId}`;
}

export function perParticipantEntryFeeTotal(perPersonAmount: number, participantCount: number): number {
  if (!Number.isFinite(perPersonAmount) || perPersonAmount <= 0 || participantCount <= 0) return 0;
  return Math.round(perPersonAmount * participantCount * 100) / 100;
}

async function ensureBudgetCategory(tripId: string, categoryId: string): Promise<void> {
  await query(
    `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
     VALUES ($1, $2, 0, 0)
     ON CONFLICT DO NOTHING`,
    [tripId, categoryId]
  );
}

async function loadBudgetParticipants(tripId: string): Promise<{
  paidBy: string;
  splitWith: string[];
  userIdByMembershipId: Map<string, string>;
}> {
  const trip = await queryOne<{ owner_id: string }>("SELECT owner_id FROM trips WHERE id = $1", [tripId]);
  const members = await query<{ membership_id: string; user_id: string }>(
    "SELECT membership_id, user_id::text FROM trip_members WHERE trip_id = $1 ORDER BY joined_at ASC",
    [tripId]
  );
  const ids = [...new Set([trip?.owner_id, ...members.map((m) => m.user_id)].filter(Boolean) as string[])];
  return {
    paidBy: ids[0] ?? trip?.owner_id ?? "",
    splitWith: ids,
    userIdByMembershipId: new Map(members.map((member) => [member.membership_id, member.user_id])),
  };
}

/** Seed category limits from onboarding allocation when only total_budget was saved. */
export async function ensureBudgetLimitsFromCreationState(
  tripId: string,
  trip: TripRow
): Promise<void> {
  const creationState = parseCreationState(trip.creation_state_json);
  if (!creationState || creationState.budgetMode === "no-limit") return;

  const totalBudget = Number(trip.total_budget ?? 0);
  if (totalBudget <= 0) return;

  const existing = await query<{ id: string; limit_amount: string }>(
    "SELECT id, limit_amount FROM budget_categories WHERE trip_id = $1",
    [tripId]
  );
  const limitSum = existing.reduce((sum, row) => sum + Number(row.limit_amount), 0);
  if (limitSum > 0) return;

  const limits = categoryLimitsFromAllocation(totalBudget, creationState.budgetAllocation);
  for (const [categoryId, limit] of Object.entries(limits)) {
    await query(
      `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
       VALUES ($1, $2, $3, 0)
       ON CONFLICT (trip_id, id)
       DO UPDATE SET limit_amount = EXCLUDED.limit_amount`,
      [tripId, categoryId, limit]
    );
  }
}

type RouteFeeRow = {
  catalog_location_id: string;
  name: string;
  category: string;
  source_category: string | null;
  entry_fee: string;
  assigned_membership_ids: string[];
};

/** Mirror paid catalog stops into budget expenses (idempotent). */
export async function syncRouteEntryFeesToBudget(tripId: string, tripCurrency: string): Promise<void> {
  const rows = await query<RouteFeeRow>(
    `SELECT tls.catalog_location_id,
            COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), '') AS name,
            lc.category,
            lc.source_category,
            lc.entry_fee,
            tls.assigned_membership_ids
     FROM trip_location_selections tls
     JOIN location_catalog lc ON lc.id = tls.catalog_location_id
     WHERE tls.trip_id = $1
       AND lc.is_active = true
       AND lc.content_status = 'published'
       AND lc.entry_fee IS NOT NULL
       AND lc.entry_fee > 0
       AND (lc.entry_fee_source_url IS NOT NULL OR lc.entry_fee_source_reference IS NOT NULL)
     ORDER BY tls.position ASC NULLS LAST`,
    [tripId]
  );
  const participants = await loadBudgetParticipants(tripId);
  if (!participants.paidBy) return;

  const activeExpenseIds = new Set<string>();
  const conversion =
    tripCurrency === ENTRY_FEE_CURRENCY ? { source: "identity", date: conversionStamp().date } : conversionStamp();

  for (const row of rows) {
    const feeByn = Number(row.entry_fee);
    if (!Number.isFinite(feeByn) || feeByn <= 0) continue;

    const assignedUserIds = [...new Set(
      (row.assigned_membership_ids ?? [])
        .map((membershipId) => participants.userIdByMembershipId.get(membershipId))
        .filter((userId): userId is string => Boolean(userId))
    )];
    // Entry fees are per-person catalog prices. The shared ledger keeps one
    // expense row per place, while allocations preserve the full ticket price
    // for every participant who selected that place. Legacy unassigned rows
    // remain group-level and therefore apply to every accepted participant.
    const splitWith = assignedUserIds.length > 0 ? assignedUserIds : participants.splitWith;
    const perPersonAmount = convertCurrency(feeByn, ENTRY_FEE_CURRENCY, tripCurrency);
    const amount = perParticipantEntryFeeTotal(perPersonAmount, splitWith.length);
    const normalizedAmountByn = perParticipantEntryFeeTotal(feeByn, splitWith.length);
    const paidBy = splitWith[0] ?? participants.paidBy;
    const categoryId = locationBudgetCategory(row.category, row.source_category);
    const existing = await queryOne<{
      id: string;
      amount: string;
      category_id: string;
      currency: string;
      normalized_amount_byn: string | null;
      source_kind: string;
      source_id: string | null;
      paid_by: string;
      split_with: unknown[];
    }>(
      "SELECT id, amount, category_id, currency, normalized_amount_byn, source_kind, source_id, paid_by::text, split_with FROM budget_expenses WHERE trip_id = $1 AND (id = ANY($2::text[]) OR (source_kind = 'activity' AND source_id = $3)) LIMIT 1",
      [tripId, [routeFeeExpenseId(tripId, row.catalog_location_id), `route-fee-${row.catalog_location_id}`], row.catalog_location_id]
    );
    const expenseId = existing?.id ?? routeFeeExpenseId(tripId, row.catalog_location_id);
    activeExpenseIds.add(expenseId);

    if (!existing) {
      await query(
        `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
         VALUES ($1, $2, 0, 0)
         ON CONFLICT DO NOTHING`,
        [tripId, categoryId]
      );
      await query(
        `INSERT INTO budget_expenses (
           id, trip_id, category_id, title, amount, currency, paid_by, split_with,
           estimated, source, source_kind, source_id, split_policy,
           normalized_amount_byn, conversion_source, conversion_date,
           created_by, updated_by, revision
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
                   true, 'catalog-verified', 'activity', $9, 'equal',
                   $10, $11, $12, $7, $7, 1)`,
        [
          expenseId,
          tripId,
          categoryId,
          `Вход: ${row.name}`,
          amount,
          tripCurrency,
          paidBy,
          splitWith,
          row.catalog_location_id,
          normalizedAmountByn,
          conversion.source,
          conversion.date,
        ]
      );
      await query(
        `UPDATE budget_categories SET spent_amount = spent_amount + $1
         WHERE trip_id = $2 AND id = $3`,
        [amount, tripId, categoryId]
      );
      continue;
    }

    const oldAmount = Number(existing.amount);
    const oldCategory = existing.category_id;
    // Compared in BYN, the currency of the ticket price: a new exchange rate
    // alone must not rewrite an expense the group has already seen.
    if (
      existing.currency === tripCurrency
      && Number(existing.normalized_amount_byn) === normalizedAmountByn
      && oldCategory === categoryId
      && existing.source_kind === "activity"
      && existing.source_id === row.catalog_location_id
      && existing.paid_by === paidBy
      && JSON.stringify((existing.split_with ?? []).map(String).sort()) === JSON.stringify([...splitWith].sort())
    ) continue;

    await query(
      `UPDATE budget_expenses
       SET category_id = $1, title = $2, amount = $3, currency = $4,
           normalized_amount_byn = $5, conversion_source = $11,
           conversion_date = $12, source = 'catalog-verified',
           source_kind = 'activity', source_id = $6, estimated = true,
           paid_by = $7, split_with = $8, split_policy = 'equal',
           updated_by = $7, updated_at = now(), revision = revision + 1
       WHERE id = $9 AND trip_id = $10`,
      [
        categoryId,
        `Вход: ${row.name}`,
        amount,
        tripCurrency,
        normalizedAmountByn,
        row.catalog_location_id,
        paidBy,
        splitWith,
        expenseId,
        tripId,
        conversion.source,
        conversion.date,
      ]
    );
    await query(
      "DELETE FROM budget_expense_allocations WHERE expense_id = $1 AND trip_id = $2",
      [expenseId, tripId]
    );

    if (oldCategory !== categoryId) {
      await query(
        `UPDATE budget_categories SET spent_amount = GREATEST(0, spent_amount - $1)
         WHERE trip_id = $2 AND id = $3`,
        [oldAmount, tripId, oldCategory]
      );
      await query(
        `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
         VALUES ($1, $2, 0, 0)
         ON CONFLICT DO NOTHING`,
        [tripId, categoryId]
      );
      await query(
        `UPDATE budget_categories SET spent_amount = spent_amount + $1
         WHERE trip_id = $2 AND id = $3`,
        [amount, tripId, categoryId]
      );
    } else {
      const diff = amount - oldAmount;
      if (diff !== 0) {
        await query(
          `UPDATE budget_categories SET spent_amount = GREATEST(0, spent_amount + $1)
           WHERE trip_id = $2 AND id = $3`,
          [diff, tripId, categoryId]
        );
      }
    }
  }

  const stale = await query<{ id: string; amount: string; category_id: string }>(
    `SELECT id, amount, category_id
     FROM budget_expenses
     WHERE trip_id = $1 AND id LIKE 'route-fee-%'`,
    [tripId]
  );

  for (const expense of stale) {
    if (activeExpenseIds.has(expense.id)) continue;
    await query("DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2", [expense.id, tripId]);
    await query(
      `UPDATE budget_categories SET spent_amount = GREATEST(0, spent_amount - $1)
       WHERE trip_id = $2 AND id = $3`,
      [Number(expense.amount), tripId, expense.category_id]
    );
  }
}

/** Mirror the nullable package-11 transport cost projection without inventing prices. */
export async function syncParticipantTransportCostsToBudget(
  tripId: string,
  tripCurrency: string
): Promise<void> {
  const plans = await query<{
    membership_id: string;
    user_id: string;
    user_name: string;
    estimated_cost: string | null;
    currency: string;
    provider_source: string | null;
    provider_fetched_at: string | null;
    provider_expires_at: string | null;
    status: string;
    updated_at: Date;
  }>(
    `SELECT p.membership_id, p.user_id::text, u.name AS user_name,
            p.estimated_cost, p.currency, p.provider_source,
            p.provider_fetched_at, p.provider_expires_at, p.status, p.updated_at
     FROM participant_travel_plans p
     JOIN users u ON u.id = p.user_id
     WHERE p.trip_id = $1`,
    [tripId]
  );
  const activeIds = new Set<string>();
  const conversion = conversionStamp();
  for (const plan of plans) {
    const sourceId = plan.membership_id;
    const expenseId = `participant-transport-${sourceId}`;
    const rawAmount = plan.estimated_cost == null ? null : Number(plan.estimated_cost);
    if (rawAmount == null || !Number.isFinite(rawAmount) || rawAmount < 0) continue;
    const amount = convertCurrency(rawAmount, plan.currency, tripCurrency);
    const normalizedByn = convertCurrency(rawAmount, plan.currency, "BYN");
    activeIds.add(expenseId);
    await ensureBudgetCategory(tripId, "transport");
    const changedRows = await query<{ id: string }>(
      `INSERT INTO budget_expenses (
         id, trip_id, category_id, title, amount, currency, paid_by, split_with,
         estimated, source, item_type, source_kind, source_id, split_policy,
         normalized_amount_byn, conversion_source, conversion_date,
         source_fetched_at, source_expires_at, created_by, updated_by, revision
       ) VALUES ($1, $2, 'transport', $3, $4, $5, $6, $7,
                 true, $8, 'transport', 'transport', $9, 'individual',
                 $10, $13, $14, $11, $12, $6, $6, 1)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         amount = EXCLUDED.amount,
         currency = EXCLUDED.currency,
         paid_by = EXCLUDED.paid_by,
         split_with = EXCLUDED.split_with,
         source = EXCLUDED.source,
         normalized_amount_byn = EXCLUDED.normalized_amount_byn,
         conversion_source = EXCLUDED.conversion_source,
         conversion_date = EXCLUDED.conversion_date,
         source_fetched_at = EXCLUDED.source_fetched_at,
         source_expires_at = EXCLUDED.source_expires_at,
         updated_by = EXCLUDED.updated_by,
         updated_at = now(),
         revision = budget_expenses.revision + 1
       WHERE (budget_expenses.amount, budget_expenses.currency, budget_expenses.source,
              budget_expenses.source_fetched_at, budget_expenses.source_expires_at)
         IS DISTINCT FROM
             (EXCLUDED.amount, EXCLUDED.currency, EXCLUDED.source,
              EXCLUDED.source_fetched_at, EXCLUDED.source_expires_at)
         -- A new exchange rate alone does not rewrite the expense: either the
         -- plan was edited after it, or the trip switched to another currency.
         AND (budget_expenses.currency <> EXCLUDED.currency OR $15::timestamptz > budget_expenses.updated_at)
       RETURNING id`,
      [
        expenseId,
        tripId,
        `Participant transport: ${plan.user_name}`,
        amount,
        tripCurrency,
        plan.user_id,
        [plan.user_id],
        "participant-manual-estimate",
        sourceId,
        normalizedByn,
        null,
        null,
        conversion.source,
        conversion.date,
        plan.updated_at,
      ]
    );
    if (changedRows.length > 0) {
      await query(
        "DELETE FROM budget_expense_allocations WHERE expense_id = $1 AND trip_id = $2",
        [expenseId, tripId]
      );
    }
  }

  const stale = await query<{ id: string }>(
    "SELECT id FROM budget_expenses WHERE trip_id = $1 AND id LIKE 'participant-transport-%'",
    [tripId]
  );
  for (const expense of stale) {
    if (!activeIds.has(expense.id)) {
      await query("DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2", [expense.id, tripId]);
    }
  }
}
