import { z } from "zod";
import { query, queryOne, withTransaction } from "../db.js";

export const budgetAllocationSchema = z.object({
  transport: z.number(),
  stay: z.number(),
  food: z.number(),
  fun: z.number(),
});

export const departureLocationSchema = z.object({
  label: z.string(),
  city: z.string(),
  country: z.string(),
  source: z.string(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export const travelDatesSchema = z.object({
  departureDate: z.string().nullable(),
  returnDate: z.string().nullable(),
  flexibleDates: z.boolean(),
});

export const routePlanningSchema = z.object({
  routeInitialized: z.boolean().optional().default(false),
  selectedRouteStops: z.array(z.unknown()),
  servicePlaceIds: z.array(z.string()).optional().default([]),
  recommendedPlaceIds: z.array(z.string()),
  dismissedSuggestedPlaceIds: z.array(z.string().max(160)).max(1000).optional().default([]),
  dismissedSuggestedEventIds: z.array(z.string().max(160)).max(1000).optional().default([]),
  selectedPlaceModalId: z.string().nullable(),
  lastAlesyaQuery: z.string(),
});

export const transportSchema = z.object({
  preferredTransport: z.string(),
  segments: z.array(z.unknown()),
});

export const tripCreationStateSchema = z.object({
  onboardingCompleted: z.boolean().optional(),
  step: z.string(),
  tripType: z.string().nullable(),
  selectedFriends: z.array(z.unknown()),
  emailInvites: z.array(z.unknown()),
  budgetMode: z.string(),
  budgetAmount: z.number(),
  budgetCurrency: z.enum(["BYN", "RUB", "USD", "EUR"]),
  budgetAllocation: budgetAllocationSchema,
  departureLocation: departureLocationSchema,
  selectedTripGoal: z.string(),
  selectedTripGoals: z.array(z.string()).optional(),
  customTripGoal: z.string().default(""),
  travelDates: travelDatesSchema,
  routePlanning: routePlanningSchema,
  transport: transportSchema,
});

export type TripCreationState = z.infer<typeof tripCreationStateSchema>;

export function defaultTripCreationState(
  overrides: Partial<TripCreationState> = {}
): TripCreationState {
  return tripCreationStateSchema.parse({
    onboardingCompleted: false,
    step: "placeholder",
    tripType: null,
    selectedFriends: [],
    emailInvites: [],
    budgetMode: "use-budget",
    budgetAmount: 3500,
    budgetCurrency: "BYN",
    budgetAllocation: {
      transport: 30,
      stay: 45,
      food: 15,
      fun: 10,
    },
    departureLocation: {
      label: "Minsk, Belarus",
      city: "Minsk",
      country: "Belarus",
      source: "default",
    },
    selectedTripGoal: "culture",
    selectedTripGoals: ["culture"],
    customTripGoal: "",
    travelDates: {
      departureDate: "auto +7 days",
      returnDate: "auto +14 days",
      flexibleDates: false,
    },
    routePlanning: {
      routeInitialized: false,
      selectedRouteStops: [],
      servicePlaceIds: [],
      recommendedPlaceIds: [],
      dismissedSuggestedPlaceIds: [],
      dismissedSuggestedEventIds: [],
      selectedPlaceModalId: null,
      lastAlesyaQuery: "",
    },
    transport: {
      preferredTransport: "car",
      segments: [],
    },
    ...overrides,
  });
}

function deepMerge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const prev = out[key];
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      prev !== null &&
      typeof prev === "object" &&
      !Array.isArray(prev)
    ) {
      out[key] = deepMerge(prev as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function mergeCreationState(
  current: TripCreationState,
  patch: Record<string, unknown>
): TripCreationState {
  const merged = deepMerge(current as unknown as Record<string, unknown>, patch);
  if (current.onboardingCompleted === true && patch.onboardingCompleted !== false) {
    merged.onboardingCompleted = true;
  }
  return tripCreationStateSchema.parse(merged);
}

export function parseCreationState(raw: unknown): TripCreationState | null {
  const parsed = tripCreationStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Load creation state; initialize default JSON when column is null. */
export async function ensureTripCreationState(tripId: string): Promise<TripCreationState> {
  const row = await queryOne<{ creation_state_json: unknown }>(
    "SELECT creation_state_json FROM trips WHERE id = $1",
    [tripId]
  );
  if (!row) throw new Error("Trip not found");

  const existing = parseCreationState(row.creation_state_json);
  if (existing) return existing;

  const created = defaultTripCreationState();
  // A concurrent PATCH/PUT may have saved a real state after the SELECT.
  // Compare-and-set avoids resetting that state from a stale GET initializer.
  const seed = await queryOne<{ creation_state_json: unknown }>(
    `UPDATE trips
     SET creation_state_json = $1::jsonb, updated_at = now()
     WHERE id = $2 AND coalesce(creation_state_json, 'null'::jsonb) = coalesce($3::jsonb, 'null'::jsonb)
     RETURNING creation_state_json`,
    [JSON.stringify(created), tripId, row.creation_state_json == null ? null : JSON.stringify(row.creation_state_json)]
  );
  if (seed) return created;
  const latest = await queryOne<{ creation_state_json: unknown }>(
    "SELECT creation_state_json FROM trips WHERE id = $1",
    [tripId]
  );
  const concurrent = parseCreationState(latest?.creation_state_json);
  if (concurrent) return concurrent;
  throw new Error("Trip creation state changed concurrently; retry");
}

export async function saveTripCreationState(
  tripId: string,
  state: TripCreationState
): Promise<TripCreationState> {
  const normalized = tripCreationStateSchema.parse(state);
  await query("UPDATE trips SET creation_state_json = $1::jsonb, updated_at = now() WHERE id = $2", [
    JSON.stringify(normalized),
    tripId,
  ]);
  return normalized;
}

/** Atomically merges a partial onboarding update under a trip row lock.
 * Concurrent PATCH requests no longer merge from the same stale snapshot.
 * Full PUT replacements remain last-write-wins until revision preconditions
 * are wired through every existing client; do not claim PUT concurrency safety.
 */
export async function patchTripCreationState(
  tripId: string,
  patch: Record<string, unknown>
): Promise<TripCreationState> {
  return withTransaction(async (client) => {
    const locked = await client.query<{ creation_state_json: unknown }>(
      "SELECT creation_state_json FROM trips WHERE id = $1 FOR UPDATE",
      [tripId]
    );
    if (!locked.rows[0]) throw new Error("Trip not found");
    const current = parseCreationState(locked.rows[0].creation_state_json) ?? defaultTripCreationState();
    const merged = mergeCreationState(current, patch);
    await client.query(
      "UPDATE trips SET creation_state_json = $1::jsonb, updated_at = now() WHERE id = $2",
      [JSON.stringify(merged), tripId]
    );
    return merged;
  });
}
