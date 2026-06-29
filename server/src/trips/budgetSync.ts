import { query, queryOne } from "../db.js";
import type { TripRow } from "../db/types.js";
import { convertCurrency } from "../lib/currency.js";
import { parseCreationState, type TripCreationState } from "./creationState.js";

const ENTRY_FEE_CURRENCY = "BYN";

const ALLOCATION_TO_CATEGORY: Record<keyof TripCreationState["budgetAllocation"], string> = {
  transport: "transport",
  stay: "accommodation",
  food: "food",
  fun: "activities",
};

export function resolveTripBudgetCurrency(trip: TripRow): string {
  const creationState = parseCreationState(trip.creation_state_json);
  if (trip.currency && trip.currency !== "USD") return trip.currency;
  if (creationState?.budgetCurrency) return creationState.budgetCurrency;
  return trip.currency ?? "BYN";
}

export function categoryLimitsFromAllocation(
  totalBudget: number,
  allocation: TripCreationState["budgetAllocation"]
): Record<string, number> {
  if (totalBudget <= 0) return {};

  const keys = Object.keys(ALLOCATION_TO_CATEGORY) as Array<keyof typeof ALLOCATION_TO_CATEGORY>;
  const limits: Record<string, number> = {};
  let assigned = 0;

  keys.forEach((key, index) => {
    const categoryId = ALLOCATION_TO_CATEGORY[key];
    const isLast = index === keys.length - 1;
    const raw = isLast
      ? totalBudget - assigned
      : Math.floor((totalBudget * allocation[key]) / 100);
    limits[categoryId] = Math.max(0, raw);
    assigned += limits[categoryId]!;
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

export function routeFeeExpenseId(catalogLocationId: string): string {
  return `route-fee-${catalogLocationId}`;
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
};

/** Mirror paid catalog stops into budget expenses (idempotent). */
export async function syncRouteEntryFeesToBudget(tripId: string, tripCurrency: string): Promise<void> {
  const rows = await query<RouteFeeRow>(
    `SELECT tls.catalog_location_id,
            COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), '') AS name,
            lc.category,
            lc.source_category,
            lc.entry_fee
     FROM trip_location_selections tls
     JOIN location_catalog lc ON lc.id = tls.catalog_location_id
     WHERE tls.trip_id = $1
       AND lc.entry_fee IS NOT NULL
       AND lc.entry_fee > 0
     ORDER BY tls.position ASC NULLS LAST`,
    [tripId]
  );
  if (rows.length === 0) return;

  const activeExpenseIds = new Set<string>();

  for (const row of rows) {
    const feeByn = Number(row.entry_fee);
    if (!Number.isFinite(feeByn) || feeByn <= 0) continue;

    const amount = convertCurrency(feeByn, ENTRY_FEE_CURRENCY, tripCurrency);
    const categoryId = locationBudgetCategory(row.category, row.source_category);
    const expenseId = routeFeeExpenseId(row.catalog_location_id);
    activeExpenseIds.add(expenseId);

    const existing = await queryOne<{ id: string; amount: string; category_id: string }>(
      "SELECT id, amount, category_id FROM budget_expenses WHERE id = $1 AND trip_id = $2",
      [expenseId, tripId]
    );

    if (!existing) {
      await query(
        `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
         VALUES ($1, $2, 0, 0)
         ON CONFLICT DO NOTHING`,
        [tripId, categoryId]
      );
      await query(
        `INSERT INTO budget_expenses (id, trip_id, category_id, title, amount, currency, paid_by, split_with)
         VALUES ($1, $2, $3, $4, $5, $6, NULL, '{}')`,
        [expenseId, tripId, categoryId, `Вход: ${row.name}`, amount, tripCurrency]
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
    if (oldAmount === amount && oldCategory === categoryId) continue;

    await query(
      `UPDATE budget_expenses
       SET category_id = $1, title = $2, amount = $3, currency = $4
       WHERE id = $5 AND trip_id = $6`,
      [categoryId, `Вход: ${row.name}`, amount, tripCurrency, expenseId, tripId]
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
