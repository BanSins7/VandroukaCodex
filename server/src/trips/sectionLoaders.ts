import { lockTrip, query, runInTransaction } from "../db.js";
import type { TripRow } from "../db/types.js";
import { backfillConfirmedBookingsToBudget } from "./bookingBudgetSync.js";
import {
  ensureBudgetLimitsFromCreationState,
  resolveTripBudgetCurrency,
  syncParticipantTransportCostsToBudget,
  syncRouteEntryFeesToBudget,
} from "./budgetSync.js";
import { safeJSON, tripMembers } from "./mapper.js";
import { ensureBudgetAllocationsInTx } from "./budgetAllocations.js";

function computeBalances(
  expenses: Array<{ id: string; paid_by: string; amount: string }>,
  allocations: Array<{ expense_id: string; participant_user_id: string; amount: string }>,
  members: Array<{ id: string; name: string; avatar?: string }>,
  currentUserId: string
) {
  const net: Record<string, number> = {};
  for (const m of members) net[m.id] = 0;

  for (const exp of expenses) {
    const amount = Number(exp.amount);
    for (const allocation of allocations) {
      if (allocation.expense_id !== exp.id) continue;
      if (net[allocation.participant_user_id] !== undefined) {
        net[allocation.participant_user_id] -= Number(allocation.amount);
      }
    }
    if (net[exp.paid_by] !== undefined) net[exp.paid_by] += amount;
  }

  return members
    .filter((m) => m.id !== currentUserId)
    .map((m) => {
      const diff = net[currentUserId] - net[m.id];
      let status: "owes_you" | "you_owe" | "settled" = "settled";
      if (diff > 0.01) status = "owes_you";
      else if (diff < -0.01) status = "you_owe";
      return {
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        status,
        amount: Math.abs(diff),
      };
    });
}

function bookingToApi(row: {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string | null;
  amount: string;
  currency: string;
  paid_by: string;
  split_with: string[];
  status: string;
  details_json: unknown;
  transport_mode: string | null;
  offer_id: string | null;
  created_at: string;
  updated_at: string;
}) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    title: row.title,
    description: row.description ?? undefined,
    amount: Number(row.amount),
    currency: row.currency,
    paid_by: row.paid_by,
    paidBy: row.paid_by,
    split_with: row.split_with,
    splitWith: row.split_with,
    status: row.status,
    details: safeJSON(row.details_json, {}),
    transport_mode: row.transport_mode,
    offer_id: row.offer_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function loadRouteSection(tripId: string) {
  const stops = await query<{
    id: string;
    day: number;
    time: string;
    name: string;
    description: string;
    lat: string;
    lng: string;
    image: string | null;
    tags_json: unknown;
    show_start: boolean;
    stop_type: string;
    place_id: string | null;
    city: string | null;
    region: string | null;
    source: string;
    requires_user_choice: boolean;
    action_url: string | null;
    cost_json: unknown;
    estimated_duration_minutes: number | null;
    position: number;
  }>(
    `SELECT id, day, time, name, description, lat, lng, image, tags_json, show_start,
            stop_type, place_id, city, region, source, requires_user_choice, action_url,
            cost_json, estimated_duration_minutes, position
     FROM route_stops WHERE trip_id = $1 ORDER BY position ASC, day ASC, time ASC`,
    [tripId]
  );

  const legs = await query<{
    id: string;
    from_stop_id: string;
    to_stop_id: string;
    mode: string;
    duration: string;
    distance: string;
    via: string | null;
    segments_json: unknown;
    booked_booking_id: string | null;
    position: number;
  }>(
    `SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, segments_json, booked_booking_id, position
     FROM route_legs WHERE trip_id = $1 ORDER BY position ASC`,
    [tripId]
  );

  const visibleStops = stops.filter(
    (stop) => stop.stop_type !== "free-day" && !stop.requires_user_choice
  );
  const visibleStopIds = new Set(visibleStops.map((stop) => stop.id));
  const visibleLegs = legs.filter(
    (leg) => visibleStopIds.has(leg.from_stop_id) && visibleStopIds.has(leg.to_stop_id)
  );

  return {
    stops: visibleStops.map((s) => ({
      id: s.id,
      day: s.day,
      time: s.time,
      name: s.name,
      description: s.description,
      coordinates: [Number(s.lat), Number(s.lng)] as [number, number],
      image: s.image ?? undefined,
      tags: safeJSON(s.tags_json, []),
      show_start: s.show_start,
      showStart: s.show_start,
      type: s.stop_type,
      place_id: s.place_id,
      placeId: s.place_id ?? undefined,
      city: s.city ?? undefined,
      region: s.region ?? undefined,
      source: s.source,
      requires_user_choice: s.requires_user_choice,
      requiresUserChoice: s.requires_user_choice,
      action_url: s.action_url,
      actionUrl: s.action_url ?? undefined,
      cost: safeJSON(s.cost_json, undefined),
      estimated_duration_minutes: s.estimated_duration_minutes,
      estimatedDurationMinutes: s.estimated_duration_minutes ?? undefined,
    })),
    legs: visibleLegs.map((l) => ({
      id: l.id,
      from_stop_id: l.from_stop_id,
      fromStopId: l.from_stop_id,
      to_stop_id: l.to_stop_id,
      toStopId: l.to_stop_id,
      mode: l.mode,
      duration: l.duration,
      distance: l.distance,
      via: l.via ?? undefined,
      segments: safeJSON(l.segments_json, undefined),
      segments_json: safeJSON(l.segments_json, undefined),
      booked_booking_id: l.booked_booking_id,
      bookedBookingId: l.booked_booking_id,
    })),
  };
}

export async function loadBudgetSection(tripId: string, userId: string, trip: TripRow) {
  const tripCurrency = resolveTripBudgetCurrency(trip);
  // Opening the budget repairs it from bookings, places and transport. Several
  // members may do that at once, so the repair is one step under the trip lock.
  await runInTransaction(async (client) => {
    await lockTrip(client, tripId);
    await backfillConfirmedBookingsToBudget(tripId);
    await ensureBudgetLimitsFromCreationState(tripId, trip);
    await syncRouteEntryFeesToBudget(tripId, tripCurrency);
    await syncParticipantTransportCostsToBudget(tripId, tripCurrency);
    await ensureBudgetAllocationsInTx(client, tripId);
    await client.query(
      `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
       SELECT $1, category_id, 0, 0 FROM budget_expenses WHERE trip_id = $1 GROUP BY category_id
       ON CONFLICT (trip_id, id) DO NOTHING`,
      [tripId]
    );
    await client.query(
      `UPDATE budget_categories c SET spent_amount = COALESCE((
         SELECT SUM(e.amount) FROM budget_expenses e
         WHERE e.trip_id = c.trip_id AND e.category_id = c.id
       ), 0) WHERE c.trip_id = $1`,
      [tripId]
    );
  });

  const categories = await query<{
    id: string;
    limit_amount: string;
    spent_amount: string;
  }>("SELECT id, limit_amount, spent_amount FROM budget_categories WHERE trip_id = $1", [tripId]);

  const expenses = await query<{
    id: string;
    category_id: string;
    title: string;
    paid_by: string;
    amount: string;
    currency: string;
    split_with: string[];
    estimated: boolean;
    source: string | null;
    day: number | null;
    item_type: string | null;
    image: string | null;
    created_at: string;
    split_policy: "equal" | "exact" | "percentage" | "individual";
    normalized_amount_byn: string | null;
    conversion_source: string;
    conversion_date: string;
    source_kind: string;
    source_id: string | null;
    source_fetched_at: string | null;
    source_expires_at: string | null;
    created_by: string | null;
    updated_by: string | null;
    updated_at: string;
    revision: number;
    settled: boolean;
  }>(
    `SELECT be.id, be.category_id, be.title, be.paid_by, be.amount, be.currency, be.split_with,
            be.estimated, be.source, be.day, be.item_type, be.created_at,
            be.split_policy, be.normalized_amount_byn, be.conversion_source,
            be.conversion_date::text, be.source_kind, be.source_id,
            be.source_fetched_at, be.source_expires_at, be.created_by::text,
            be.updated_by::text, be.updated_at, be.revision, be.settled,
            COALESCE(rs.image, lc.image) AS image
     FROM budget_expenses be
     LEFT JOIN route_stops rs
       ON rs.trip_id = be.trip_id AND be.id = 'route-plan-stop-' || rs.id
     LEFT JOIN location_catalog lc
       ON be.id LIKE 'route-fee-%' AND be.source_kind = 'activity' AND lc.id = be.source_id
     WHERE be.trip_id = $1
     ORDER BY be.created_at DESC`,
    [tripId]
  );

  const allocations = await query<{
    expense_id: string;
    membership_id: string | null;
    participant_user_id: string;
    participant_name_snapshot: string;
    amount: string;
    percentage: string | null;
  }>(
    `SELECT expense_id, membership_id, participant_user_id,
            participant_name_snapshot, amount, percentage
     FROM budget_expense_allocations
     WHERE trip_id = $1
     ORDER BY participant_name_snapshot ASC, participant_user_id ASC`,
    [tripId]
  );
  const allocationsByExpense = new Map<string, typeof allocations>();
  for (const allocation of allocations) {
    const rows = allocationsByExpense.get(allocation.expense_id) ?? [];
    rows.push(allocation);
    allocationsByExpense.set(allocation.expense_id, rows);
  }

  const members = await tripMembers(tripId);
  const memberById = new Map(members.map((member) => [member.id, member]));
  const participantIds = new Set<string>([userId]);
  for (const member of members) participantIds.add(member.id);
  for (const expense of expenses) {
    if (expense.paid_by) participantIds.add(expense.paid_by);
    for (const id of expense.split_with) participantIds.add(id);
  }
  for (const allocation of allocations) participantIds.add(allocation.participant_user_id);
  const balanceMembers = [...participantIds].map((id) => {
    const member = memberById.get(id);
    return member ?? { id, name: id === userId ? "You" : "Traveler", avatar: undefined };
  });
  const totalSpent = allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0);
  const categoryIds = [...new Set(expenses.map((expense) => expense.category_id))];
  const participantTotals = [...participantIds].map((participantUserId) => {
    const member = memberById.get(participantUserId);
    const participantAllocations = allocations.filter(
      (allocation) => allocation.participant_user_id === participantUserId
    );
    return {
      userId: participantUserId,
      name: member?.name ?? (participantUserId === userId ? "You" : "Former participant"),
      amount: participantAllocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0),
      categories: categoryIds.map((categoryId) => ({
        categoryId,
        amount: participantAllocations
          .filter((allocation) => expenses.find((expense) => expense.id === allocation.expense_id)?.category_id === categoryId)
          .reduce((sum, allocation) => sum + Number(allocation.amount), 0),
      })).filter((category) => category.amount > 0),
    };
  });
  const warnings: Array<{ key: string; fallback: string; severity: "warning" | "danger" | "info" }> = [];
  const totalBudget = Number(trip.total_budget);
  const hasEstimated = expenses.some((e) => e.estimated);
  const hasUserChoice = await query<{ ok: number }>(
    "SELECT 1 AS ok FROM route_stops WHERE trip_id = $1 AND requires_user_choice = true LIMIT 1",
    [tripId]
  );
  const accommodation = categories.find((c) => c.id === "accommodation");
  if (totalBudget > 0 && totalSpent > totalBudget) {
    warnings.push({
      key: "tripWorkspace.budget.warnings.budgetExceeded",
      fallback: "Budget exceeded",
      severity: "danger",
    });
  }
  if (
    accommodation &&
    Number(accommodation.limit_amount) > 0 &&
    Number(accommodation.spent_amount) > Number(accommodation.limit_amount)
  ) {
    warnings.push({
      key: "tripWorkspace.budget.warnings.accommodationTooLow",
      fallback: "Accommodation not included because budget is too low",
      severity: "warning",
    });
  }
  if (hasEstimated) {
    warnings.push({
      key: "tripWorkspace.budget.warnings.estimatedCosts",
      fallback: "Some costs are estimated",
      severity: "info",
    });
  }
  if (hasUserChoice.length > 0) {
    warnings.push({
      key: "tripWorkspace.budget.warnings.requiresUserChoice",
      fallback: "Some costs require user choice",
      severity: "warning",
    });
  }

  return {
    currency: tripCurrency,
    total_budget: totalBudget,
    total_spent: totalSpent,
    my_total: participantTotals.find((participant) => participant.userId === userId)?.amount ?? 0,
    participant_totals: participantTotals,
    traveler_count: Math.max(1, balanceMembers.length),
    warnings,
    categories: categories.map((c) => ({
      id: c.id,
      spent: Number(c.spent_amount),
      limit: Number(c.limit_amount),
    })),
    balances: computeBalances(expenses, allocations, balanceMembers, userId),
    expenses: expenses.map((e) => ({
      id: e.id,
      category_id: e.category_id,
      categoryId: e.category_id,
      title: e.title,
      paid_by: e.paid_by,
      paidBy: e.paid_by,
      amount: Number(e.amount),
      currency: e.currency,
      estimated: e.estimated,
      source: e.source ?? undefined,
      day: e.day ?? undefined,
      item_type: e.item_type ?? undefined,
      itemType: e.item_type ?? undefined,
      image: e.image ?? undefined,
      split_with: e.split_with,
      splitWith: e.split_with,
      splitPolicy: e.split_policy,
      normalizedAmountByn: e.normalized_amount_byn == null ? null : Number(e.normalized_amount_byn),
      conversionSource: e.conversion_source,
      conversionDate: e.conversion_date,
      sourceKind: e.source_kind,
      sourceId: e.source_id,
      sourceFetchedAt: e.source_fetched_at,
      sourceExpiresAt: e.source_expires_at,
      createdBy: e.created_by,
      updatedBy: e.updated_by,
      updatedAt: e.updated_at,
      revision: e.revision,
      settled: e.settled,
      allocations: (allocationsByExpense.get(e.id) ?? []).map((allocation) => ({
        membershipId: allocation.membership_id,
        userId: allocation.participant_user_id,
        name: allocation.participant_name_snapshot,
        amount: Number(allocation.amount),
        percentage: allocation.percentage == null ? null : Number(allocation.percentage),
      })),
      created_at: e.created_at,
      createdAt: e.created_at,
    })),
  };
}

export async function loadBookingsSection(tripId: string) {
  const saved = await query<{
    id: string;
    type: string;
    category: string;
    title: string;
    description: string | null;
    amount: string;
    currency: string;
    paid_by: string;
    split_with: string[];
    status: string;
    details_json: unknown;
    transport_mode: string | null;
    offer_id: string | null;
    created_at: string;
    updated_at: string;
  }>(`SELECT * FROM trip_bookings WHERE trip_id = $1 ORDER BY created_at DESC`, [tripId]);

  const offers = await query<{ payload_json: unknown }>(
    `SELECT payload_json FROM transport_offers_cache
     WHERE (trip_id = $1 OR trip_id IS NULL) AND expires_at > now()
     ORDER BY expires_at DESC LIMIT 50`,
    [tripId]
  );

  return {
    saved: saved.map(bookingToApi),
    offers: offers.flatMap((o) => {
      const payload = safeJSON<unknown[]>(o.payload_json, []);
      return Array.isArray(payload) ? payload : [];
    }),
  };
}

export async function loadLocationsSection(tripId: string) {
  const selected = await query<{
    selection_id: string;
    catalog_location_id: string;
    lat: string;
    lng: string;
    name: string | null;
    description: string | null;
    estimated_time: string | null;
    added_by: string | null;
    added_by_kind: "user" | "system" | "unknown";
    added_by_name: string | null;
    added_at: string;
    updated_by: string | null;
    updated_by_name: string | null;
    updated_at: string;
    source: "manual" | "onboarding" | "alesya" | "import";
    status: "planned" | "confirmed" | "completed" | "cancelled";
    day: number | null;
    start_time: string | null;
    assigned_membership_ids: string[];
    revision: number;
    position: number;
  }>(
    `SELECT tls.selection_id, tls.catalog_location_id, tls.lat, tls.lng,
            COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), tls.name, '') AS name,
            COALESCE(tls.description, lc.description, '') AS description,
            tls.estimated_time, tls.added_by::text, tls.added_by_kind,
            CASE
              WHEN tls.added_by_kind = 'system' THEN 'Алеся'
              WHEN tls.added_by_kind = 'unknown' THEN NULL
              ELSE added_user.name
            END AS added_by_name,
            tls.added_at, tls.updated_by::text, updated_user.name AS updated_by_name,
            tls.updated_at, tls.source, tls.status, tls.day, tls.start_time,
            tls.assigned_membership_ids, tls.revision, tls.position
     FROM trip_location_selections tls
     LEFT JOIN location_catalog lc ON lc.id = tls.catalog_location_id
     LEFT JOIN users added_user ON added_user.id = tls.added_by
     LEFT JOIN users updated_user ON updated_user.id = tls.updated_by
     WHERE tls.trip_id = $1
     ORDER BY tls.position ASC NULLS LAST, tls.selection_id ASC`,
    [tripId]
  );

  return {
    selected: selected.map((s) => ({
      selectionId: s.selection_id,
      id: s.catalog_location_id,
      name: s.name ?? "",
      description: s.description ?? "",
      coordinates: [Number(s.lat), Number(s.lng)] as [number, number],
      estimatedTime: s.estimated_time ?? undefined,
      addedBy: s.added_by,
      addedByKind: s.added_by_kind,
      addedByName: s.added_by_name ?? (s.added_by_kind === "unknown" ? "Unknown" : undefined),
      addedAt: s.added_at,
      updatedBy: s.updated_by,
      updatedByName: s.updated_by_name ?? undefined,
      updatedAt: s.updated_at,
      source: s.source,
      status: s.status,
      day: s.day ?? undefined,
      startTime: s.start_time ?? undefined,
      assignedMembershipIds: s.assigned_membership_ids,
      revision: s.revision,
      position: s.position,
    })),
    catalog_version: "2024-06",
  };
}

export const WORKSPACE_SECTIONS = ["route", "budget", "locations"] as const;
export type WorkspaceSection = (typeof WORKSPACE_SECTIONS)[number];

export function parseWorkspaceSections(raw: string | undefined): WorkspaceSection[] {
  if (!raw?.trim()) return [...WORKSPACE_SECTIONS];
  const allowed = new Set<string>(WORKSPACE_SECTIONS);
  const parsed = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is WorkspaceSection => allowed.has(s));
  return parsed.length > 0 ? parsed : [...WORKSPACE_SECTIONS];
}
