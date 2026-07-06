import { query } from "../db.js";
import type { TripRow } from "../db/types.js";
import { backfillConfirmedBookingsToBudget } from "./bookingBudgetSync.js";
import { safeJSON, tripMembers } from "./mapper.js";

function computeBalances(
  expenses: Array<{ paid_by: string; amount: string; split_with: string[] }>,
  members: Array<{ id: string; name: string; avatar?: string }>,
  currentUserId: string
) {
  const net: Record<string, number> = {};
  for (const m of members) net[m.id] = 0;

  for (const exp of expenses) {
    const amount = Number(exp.amount);
    const splitWith = exp.split_with.length > 0 ? exp.split_with : [exp.paid_by];
    const share = amount / splitWith.length;
    for (const uid of splitWith) {
      if (net[uid] !== undefined) net[uid] -= share;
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

function noteToApi(row: {
  id: string;
  title: string;
  preview: string;
  intro: string;
  todo_section: string;
  places_section: string;
  todos_json: unknown;
  places_json: unknown;
  alesya_blocks_json: unknown;
  show_alesya_bubble: boolean;
  active_editor_id: string | null;
  active_editor_color: string | null;
  updated_at: string;
}) {
  return {
    id: row.id,
    title: row.title,
    preview: row.preview,
    intro: row.intro,
    todo_section: row.todo_section,
    todoSection: row.todo_section,
    places_section: row.places_section,
    placesSection: row.places_section,
    todos: safeJSON(row.todos_json, []),
    places: safeJSON(row.places_json, []),
    alesya_blocks: safeJSON(row.alesya_blocks_json, []),
    alesyaBlocks: safeJSON(row.alesya_blocks_json, []),
    show_alesya_bubble: row.show_alesya_bubble,
    showAlesyaBubble: row.show_alesya_bubble,
    active_editor: row.active_editor_id
      ? { id: row.active_editor_id, color: row.active_editor_color ?? "#4D7895" }
      : undefined,
    edited_minutes_ago: Math.max(
      0,
      Math.floor((Date.now() - new Date(row.updated_at).getTime()) / 60_000)
    ),
    editedMinutesAgo: Math.max(
      0,
      Math.floor((Date.now() - new Date(row.updated_at).getTime()) / 60_000)
    ),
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
    booked_booking_id: string | null;
    position: number;
  }>(
    `SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, booked_booking_id, position
     FROM route_legs WHERE trip_id = $1 ORDER BY position ASC`,
    [tripId]
  );

  return {
    stops: stops.map((s) => ({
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
    legs: legs.map((l) => ({
      id: l.id,
      from_stop_id: l.from_stop_id,
      fromStopId: l.from_stop_id,
      to_stop_id: l.to_stop_id,
      toStopId: l.to_stop_id,
      mode: l.mode,
      duration: l.duration,
      distance: l.distance,
      via: l.via ?? undefined,
      booked_booking_id: l.booked_booking_id,
      bookedBookingId: l.booked_booking_id,
    })),
  };
}

export async function loadBudgetSection(tripId: string, userId: string, trip: TripRow) {
  await backfillConfirmedBookingsToBudget(tripId);

  const {
    ensureBudgetLimitsFromCreationState,
    resolveTripBudgetCurrency,
    syncGeneratedRoutePlanCostsToBudget,
    syncRouteEntryFeesToBudget,
  } =
    await import("./budgetSync.js");
  const tripCurrency = resolveTripBudgetCurrency(trip);
  await ensureBudgetLimitsFromCreationState(tripId, trip);
  await syncRouteEntryFeesToBudget(tripId, tripCurrency);
  await syncGeneratedRoutePlanCostsToBudget(tripId, tripCurrency);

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
  }>(
    `SELECT be.id, be.category_id, be.title, be.paid_by, be.amount, be.currency, be.split_with,
            be.estimated, be.source, be.day, be.item_type, be.created_at,
            COALESCE(rs.image, lc.image) AS image
     FROM budget_expenses be
     LEFT JOIN route_stops rs
       ON rs.trip_id = be.trip_id AND be.id = 'route-plan-stop-' || rs.id
     LEFT JOIN location_catalog lc
       ON be.id = 'route-fee-' || lc.id
     WHERE be.trip_id = $1
     ORDER BY be.created_at DESC`,
    [tripId]
  );

  const members = await tripMembers(tripId);
  const memberById = new Map(members.map((member) => [member.id, member]));
  const participantIds = new Set<string>([userId]);
  for (const member of members) participantIds.add(member.id);
  for (const expense of expenses) {
    if (expense.paid_by) participantIds.add(expense.paid_by);
    for (const id of expense.split_with) participantIds.add(id);
  }
  const balanceMembers = [...participantIds].map((id) => {
    const member = memberById.get(id);
    return member ?? { id, name: id === userId ? "You" : "Traveler", avatar: undefined };
  });
  const totalSpent = categories.reduce((s, c) => s + Number(c.spent_amount), 0);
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
    traveler_count: Math.max(1, balanceMembers.length),
    warnings,
    categories: categories.map((c) => ({
      id: c.id,
      spent: Number(c.spent_amount),
      limit: Number(c.limit_amount),
    })),
    balances: computeBalances(expenses, balanceMembers, userId),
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

export async function loadNotesSection(tripId: string) {
  const rows = await query<{
    id: string;
    title: string;
    preview: string;
    intro: string;
    todo_section: string;
    places_section: string;
    todos_json: unknown;
    places_json: unknown;
    alesya_blocks_json: unknown;
    show_alesya_bubble: boolean;
    active_editor_id: string | null;
    active_editor_color: string | null;
    updated_at: string;
  }>("SELECT * FROM trip_notes WHERE trip_id = $1 ORDER BY updated_at DESC", [tripId]);
  return rows.map(noteToApi);
}

export async function loadLocationsSection(tripId: string) {
  const selected = await query<{
    catalog_location_id: string;
    lat: string;
    lng: string;
    name: string | null;
    description: string | null;
    estimated_time: string | null;
  }>(
    `SELECT tls.catalog_location_id, tls.lat, tls.lng,
            COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), tls.name, '') AS name,
            COALESCE(tls.description, lc.description, '') AS description,
            tls.estimated_time
     FROM trip_location_selections tls
     LEFT JOIN location_catalog lc ON lc.id = tls.catalog_location_id
     WHERE tls.trip_id = $1
     ORDER BY tls.position ASC NULLS LAST, tls.catalog_location_id ASC`,
    [tripId]
  );

  return {
    selected: selected.map((s) => ({
      id: s.catalog_location_id,
      name: s.name ?? "",
      description: s.description ?? "",
      coordinates: [Number(s.lat), Number(s.lng)] as [number, number],
      estimatedTime: s.estimated_time ?? undefined,
    })),
    catalog_version: "2024-06",
  };
}

export const WORKSPACE_SECTIONS = ["route", "budget", "bookings", "notes", "locations"] as const;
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
