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

export function routeFeeExpenseId(catalogLocationId: string): string {
  return `route-fee-${catalogLocationId}`;
}

export function perParticipantEntryFeeTotal(perPersonAmount: number, participantCount: number): number {
  if (!Number.isFinite(perPersonAmount) || perPersonAmount <= 0 || participantCount <= 0) return 0;
  return Math.round(perPersonAmount * participantCount * 100) / 100;
}

function routePlanExpenseId(id: string): string {
  return `route-plan-${id}`;
}

async function ensureBudgetCategory(tripId: string, categoryId: string): Promise<void> {
  await query(
    `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
     VALUES ($1, $2, 0, 0)
     ON CONFLICT DO NOTHING`,
    [tripId, categoryId]
  );
}

function parseCost(raw: unknown): {
  amount: number;
  currency: string;
  estimated: boolean;
  source?: string;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const amount = Number(value.amount);
  const currency = typeof value.currency === "string" ? value.currency : "BYN";
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return {
    amount,
    currency,
    estimated: value.estimated !== false,
    source: typeof value.source === "string" ? value.source : undefined,
  };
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

async function insertGeneratedExpense(args: {
  id: string;
  tripId: string;
  categoryId: string;
  title: string;
  amount: number;
  currency: string;
  paidBy: string;
  splitWith: string[];
  estimated: boolean;
  source?: string;
  day?: number | null;
  itemType: string;
}): Promise<string | null> {
  if (!args.paidBy || !Number.isFinite(args.amount) || args.amount <= 0) return null;
  await ensureBudgetCategory(args.tripId, args.categoryId);
  const changedRows = await query<{ id: string }>(
    `INSERT INTO budget_expenses (
       id, trip_id, category_id, title, amount, currency, paid_by, split_with,
       estimated, source, day, item_type, source_kind, source_id, split_policy,
       normalized_amount_byn, conversion_source, conversion_date,
       created_by, updated_by, revision
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
             $13, $1, 'equal', $14, 'static-config-v1', CURRENT_DATE,
             $7, $7, 1)
     ON CONFLICT (id) DO UPDATE SET
       category_id = EXCLUDED.category_id,
       title = EXCLUDED.title,
       amount = EXCLUDED.amount,
       currency = EXCLUDED.currency,
       paid_by = EXCLUDED.paid_by,
       split_with = EXCLUDED.split_with,
       estimated = EXCLUDED.estimated,
       source = EXCLUDED.source,
       day = EXCLUDED.day,
       item_type = EXCLUDED.item_type,
       source_kind = EXCLUDED.source_kind,
       source_id = EXCLUDED.source_id,
       split_policy = EXCLUDED.split_policy,
       normalized_amount_byn = EXCLUDED.normalized_amount_byn,
       conversion_source = EXCLUDED.conversion_source,
       conversion_date = EXCLUDED.conversion_date,
       updated_by = EXCLUDED.updated_by,
       updated_at = now(),
       revision = budget_expenses.revision + 1
     WHERE (budget_expenses.category_id, budget_expenses.title, budget_expenses.amount,
            budget_expenses.currency, budget_expenses.paid_by, budget_expenses.split_with,
            budget_expenses.estimated, budget_expenses.source, budget_expenses.day,
            budget_expenses.item_type, budget_expenses.source_kind,
            budget_expenses.normalized_amount_byn)
       IS DISTINCT FROM
           (EXCLUDED.category_id, EXCLUDED.title, EXCLUDED.amount,
            EXCLUDED.currency, EXCLUDED.paid_by, EXCLUDED.split_with,
            EXCLUDED.estimated, EXCLUDED.source, EXCLUDED.day,
            EXCLUDED.item_type, EXCLUDED.source_kind,
            EXCLUDED.normalized_amount_byn)
     RETURNING id`,
    [
      args.id,
      args.tripId,
      args.categoryId,
      args.title,
      args.amount,
      args.currency,
      args.paidBy,
      args.splitWith,
      args.estimated,
      args.source ?? null,
      args.day ?? null,
      args.itemType,
      args.itemType === "transport"
        ? "transport"
        : args.itemType === "accommodation"
          ? "lodging"
          : args.itemType === "restaurant"
            ? "food"
            : args.itemType === "reserve"
              ? "reserve"
              : "activity",
      convertCurrency(args.amount, args.currency, "BYN"),
    ]
  );
  if (changedRows.length > 0) {
    await query(
      "DELETE FROM budget_expense_allocations WHERE expense_id = $1 AND trip_id = $2",
      [args.id, args.tripId]
    );
  }
  return args.id;
}

function stopTypeToBudgetCategory(stopType: string): string {
  if (stopType === "accommodation") return "accommodation";
  if (stopType === "restaurant") return "food";
  if (stopType === "transport") return "transport";
  if (stopType === "attraction") return "activities";
  return "other";
}

function fallbackStopTitle(stop: { day: number; name: string; stop_type: string }): string {
  const name = stop.name?.trim() ?? "";
  if (name && !/нет названия|без названия|no name|untitled|unknown/i.test(name)) return name;
  if (stop.stop_type === "accommodation") return `Accommodation, day ${stop.day}`;
  if (stop.stop_type === "restaurant") return `Meal stop, day ${stop.day}`;
  return `Route stop, day ${stop.day}`;
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng *
      sinLng;
  return r * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function transportEstimateByn(mode: string, km: number, travelerCount: number): number {
  if (!Number.isFinite(km) || km <= 0 || mode === "walk") return 0;
  const adjustedKm = km * 1.25;
  if (mode === "bus" || mode === "train" || mode === "transit") return adjustedKm * 0.18 * travelerCount;
  if (mode === "flight") return adjustedKm * 0.7 * travelerCount;
  return adjustedKm * 0.35;
}

function inclusiveTripDays(startDate: string | null, endDate: string | null): number {
  if (!startDate || !endDate) return 1;
  const start = new Date(`${startDate.slice(0, 10)}T00:00:00Z`).getTime();
  const end = new Date(`${endDate.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 1;
  return Math.min(90, Math.floor((end - start) / 86_400_000) + 1);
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
    const expenseId = routeFeeExpenseId(row.catalog_location_id);
    activeExpenseIds.add(expenseId);

    const existing = await queryOne<{
      id: string;
      amount: string;
      category_id: string;
      source_kind: string;
      source_id: string | null;
      paid_by: string;
      split_with: unknown[];
    }>(
      "SELECT id, amount, category_id, source_kind, source_id, paid_by::text, split_with FROM budget_expenses WHERE id = $1 AND trip_id = $2",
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
        `INSERT INTO budget_expenses (
           id, trip_id, category_id, title, amount, currency, paid_by, split_with,
           estimated, source, source_kind, source_id, split_policy,
           normalized_amount_byn, conversion_source, conversion_date,
           created_by, updated_by, revision
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
                   true, 'catalog-verified', 'activity', $9, 'equal',
                   $10, 'identity', CURRENT_DATE, $7, $7, 1)`,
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
    if (
      oldAmount === amount
      && oldCategory === categoryId
      && existing.source_kind === "activity"
      && existing.source_id === row.catalog_location_id
      && existing.paid_by === paidBy
      && JSON.stringify((existing.split_with ?? []).map(String).sort()) === JSON.stringify([...splitWith].sort())
    ) continue;

    await query(
      `UPDATE budget_expenses
       SET category_id = $1, title = $2, amount = $3, currency = $4,
           normalized_amount_byn = $5, conversion_source = 'identity',
           conversion_date = CURRENT_DATE, source = 'catalog-verified',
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
  }>(
    `SELECT p.membership_id, p.user_id::text, u.name AS user_name,
            p.estimated_cost, p.currency, p.provider_source,
            p.provider_fetched_at, p.provider_expires_at, p.status
     FROM participant_travel_plans p
     JOIN users u ON u.id = p.user_id
     WHERE p.trip_id = $1`,
    [tripId]
  );
  const activeIds = new Set<string>();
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
                 $10, 'static-config-v1', CURRENT_DATE, $11, $12, $6, $6, 1)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         amount = EXCLUDED.amount,
         currency = EXCLUDED.currency,
         paid_by = EXCLUDED.paid_by,
         split_with = EXCLUDED.split_with,
         source = EXCLUDED.source,
         normalized_amount_byn = EXCLUDED.normalized_amount_byn,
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

/** Mirror generated accommodation, meal, transport, and reserve estimates into budget expenses. */
export async function syncGeneratedRoutePlanCostsToBudget(
  tripId: string,
  tripCurrency: string
): Promise<void> {
  const activeExpenseIds = new Set<string>();

  const participants = await loadBudgetParticipants(tripId);
  if (!participants.paidBy) return;
  const tripDates = await queryOne<{
    start_date: string | null;
    end_date: string | null;
    creation_state_json: unknown;
  }>(
    "SELECT start_date::text, end_date::text, creation_state_json FROM trips WHERE id = $1",
    [tripId]
  );
  const creationState = parseCreationState(tripDates?.creation_state_json);
  const plannedTravelerCount = creationState?.tripType === "friends"
    ? 1 + creationState.selectedFriends.length + creationState.emailInvites.length
    : 1;
  const travelerCount = Math.max(1, participants.splitWith.length, plannedTravelerCount);
  const tripDays = inclusiveTripDays(tripDates?.start_date ?? null, tripDates?.end_date ?? null);

  // A new trip can already have travel dates and a configured budget while the
  // route itself is still empty. In that state there is nothing to estimate:
  // creating accommodation/meal/reserve expenses from dates alone makes a brand
  // new trip look overspent before the user has added a single route point.
  const routePresence = await queryOne<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM route_stops
     WHERE trip_id = $1
       AND stop_type <> 'free-day'`,
    [tripId]
  );
  if (Number(routePresence?.count ?? 0) === 0) {
    await query(
      "DELETE FROM budget_expenses WHERE trip_id = $1 AND id LIKE 'route-plan-%'",
      [tripId]
    );
    return;
  }

  const stops = await query<{
    id: string;
    day: number;
    name: string;
    stop_type: string;
    cost_json: unknown;
    source: string | null;
    requires_user_choice: boolean;
  }>(
    `SELECT id, day, name, stop_type, cost_json, source, requires_user_choice
     FROM route_stops
     WHERE trip_id = $1
       AND cost_json IS NOT NULL
     ORDER BY position ASC`,
    [tripId]
  );

  let generatedSubtotal = 0;
  const generatedCategories = new Set<string>();

  for (const stop of stops) {
    if (stop.stop_type === "free-day" || (stop.requires_user_choice && stop.source === "user-choice")) {
      continue;
    }

    const cost = parseCost(stop.cost_json);
    if (!cost) continue;

    const amount = convertCurrency(cost.amount, cost.currency, tripCurrency);
    const categoryId = stopTypeToBudgetCategory(stop.stop_type);
    generatedCategories.add(categoryId);
    generatedSubtotal += amount;

    const syncedExpenseId = await insertGeneratedExpense({
      id: routePlanExpenseId(`stop-${stop.id}`),
      tripId,
      categoryId,
      title: fallbackStopTitle(stop),
      amount,
      currency: tripCurrency,
      paidBy: participants.paidBy,
      splitWith: participants.splitWith,
      estimated: cost.estimated,
      source: cost.source ?? stop.source ?? "estimated",
      day: stop.day,
      itemType: stop.stop_type,
    });
    if (syncedExpenseId) activeExpenseIds.add(syncedExpenseId);
  }

  if (!generatedCategories.has("accommodation") && tripDays > 1) {
    const nights = tripDays - 1;
    const rooms = Math.max(1, Math.ceil(travelerCount / 2));
    const amount = convertCurrency(nights * rooms * 140, "BYN", tripCurrency);
    generatedSubtotal += amount;
    const syncedExpenseId = await insertGeneratedExpense({
      id: routePlanExpenseId("accommodation-estimate"),
      tripId,
      categoryId: "accommodation",
      title: `Accommodation estimate: ${nights} night${nights === 1 ? "" : "s"}`,
      amount,
      currency: tripCurrency,
      paidBy: participants.paidBy,
      splitWith: participants.splitWith,
      estimated: true,
      source: "configured-fallback",
      itemType: "accommodation",
    });
    if (syncedExpenseId) activeExpenseIds.add(syncedExpenseId);
  }

  if (!generatedCategories.has("food")) {
    const amount = convertCurrency(tripDays * travelerCount * 75, "BYN", tripCurrency);
    generatedSubtotal += amount;
    const syncedExpenseId = await insertGeneratedExpense({
      id: routePlanExpenseId("food-estimate"),
      tripId,
      categoryId: "food",
      title: `Meals estimate: ${tripDays} day${tripDays === 1 ? "" : "s"}`,
      amount,
      currency: tripCurrency,
      paidBy: participants.paidBy,
      splitWith: participants.splitWith,
      estimated: true,
      source: "configured-fallback",
      itemType: "restaurant",
    });
    if (syncedExpenseId) activeExpenseIds.add(syncedExpenseId);
  }

  const legs = await query<{
    id: string;
    mode: string;
    booked_booking_id: string | null;
    from_lat: string;
    from_lng: string;
    to_lat: string;
    to_lng: string;
  }>(
    `SELECT rl.id, rl.mode, rl.booked_booking_id,
            fs.lat AS from_lat, fs.lng AS from_lng,
            ts.lat AS to_lat, ts.lng AS to_lng
     FROM route_legs rl
     JOIN route_stops fs ON fs.id = rl.from_stop_id
     JOIN route_stops ts ON ts.id = rl.to_stop_id
     WHERE rl.trip_id = $1
     ORDER BY rl.position ASC`,
    [tripId]
  );

  const transportByn = legs.reduce((sum, leg) => {
    if (leg.booked_booking_id) return sum;
    const km = haversineKm(
      { lat: Number(leg.from_lat), lng: Number(leg.from_lng) },
      { lat: Number(leg.to_lat), lng: Number(leg.to_lng) }
    );
    return sum + transportEstimateByn(leg.mode, km, travelerCount);
  }, 0);

  if (transportByn > 0) {
    const amount = convertCurrency(Math.round(transportByn), "BYN", tripCurrency);
    generatedSubtotal += amount;
    const syncedExpenseId = await insertGeneratedExpense({
      id: routePlanExpenseId("transport-estimate"),
      tripId,
      categoryId: "transport",
      title: "Estimated route transport",
      amount,
      currency: tripCurrency,
      paidBy: participants.paidBy,
      splitWith: participants.splitWith,
      estimated: true,
      source: "configured-fallback",
      itemType: "transport",
    });
    if (syncedExpenseId) activeExpenseIds.add(syncedExpenseId);
  }

  if (generatedSubtotal > 0) {
    const syncedExpenseId = await insertGeneratedExpense({
      id: routePlanExpenseId("reserve-10-percent"),
      tripId,
      categoryId: "other",
      title: "Miscellaneous reserve (10%)",
      amount: Math.round(generatedSubtotal * 0.1 * 100) / 100,
      currency: tripCurrency,
      paidBy: participants.paidBy,
      splitWith: participants.splitWith,
      estimated: true,
      source: "configured-fallback",
      itemType: "reserve",
    });
    if (syncedExpenseId) activeExpenseIds.add(syncedExpenseId);
  }

  const stale = await query<{ id: string }>(
    "SELECT id FROM budget_expenses WHERE trip_id = $1 AND id LIKE 'route-plan-%'",
    [tripId]
  );
  for (const expense of stale) {
    if (!activeExpenseIds.has(expense.id)) {
      await query("DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2", [expense.id, tripId]);
    }
  }
}
