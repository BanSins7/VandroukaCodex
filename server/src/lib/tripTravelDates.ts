import type { DbClient } from "../db/pool.js";
import { toDateKey } from "./dates.js";
import { parseCreationState } from "../trips/creationState.js";

/** Parse ISO date or onboarding "auto +N days" into yyyy-MM-dd. */
export function resolveTravelDateString(value: string | null | undefined): string {
  if (!value?.trim()) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const autoMatch = value.match(/^auto\s+\+(\d+)\s+days?$/i);
  if (autoMatch) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + Number(autoMatch[1]));
    return toDateKey(d);
  }
  return "";
}

export function tripDurationDays(startDate: string, endDate: string): number {
  if (!startDate) return 3;
  if (!endDate) return 3;
  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);
  const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
  return Math.min(days, 14);
}

/** Morning / afternoon slots on consecutive trip days from onboarding start. */
export function stopDayAndTime(
  index: number,
  total: number,
  tripDays: number
): { day: number; time: string } {
  const days = Math.max(1, tripDays);
  const slotsPerDay = 2;

  if (total <= days) {
    return {
      day: Math.min(index + 1, days),
      time: `${String(10 + (index % 2) * 4).padStart(2, "0")}:00`,
    };
  }

  const clampedIndex = Math.min(index, days * slotsPerDay - 1);
  const day = Math.min(Math.floor(clampedIndex / slotsPerDay) + 1, days);
  const slotInDay = clampedIndex % slotsPerDay;
  return {
    day,
    time: `${String(10 + slotInDay * 4).padStart(2, "0")}:00`,
  };
}

export async function loadTripTravelDates(
  client: DbClient,
  tripId: string
): Promise<{ startDate: string; endDate: string } | null> {
  const res = await client.query<{
    start_date: string | null;
    end_date: string | null;
    creation_state_json: unknown;
  }>(
    "SELECT start_date::text, end_date::text, creation_state_json FROM trips WHERE id = $1",
    [tripId]
  );
  const row = res.rows[0];
  if (!row) return null;

  let startDate = row.start_date ? toDateKey(row.start_date) : "";
  let endDate = row.end_date ? toDateKey(row.end_date) : "";

  const cs = parseCreationState(row.creation_state_json);
  if (cs) {
    const creationStart = resolveTravelDateString(cs.travelDates.departureDate);
    const creationEnd = resolveTravelDateString(cs.travelDates.returnDate);
    // Once onboarding is complete, its persisted date choice is the canonical
    // source. This repairs legacy trips whose start_date/end_date columns lagged
    // behind the creation-state snapshot.
    if (cs.onboardingCompleted === true) {
      if (creationStart) startDate = creationStart;
      if (creationEnd) endDate = creationEnd;
    } else {
      if (!startDate) startDate = creationStart;
      if (!endDate) endDate = creationEnd;
    }
  }

  if (!startDate) return null;

  if (!endDate) {
    const fallbackEnd = new Date(`${startDate}T12:00:00`);
    fallbackEnd.setDate(fallbackEnd.getDate() + 6);
    endDate = toDateKey(fallbackEnd);
  }

  return { startDate, endDate };
}

/** Persist resolved travel dates when trip columns are still null. */
export async function ensureTripTravelDatesInTx(
  client: DbClient,
  tripId: string
): Promise<{ startDate: string; endDate: string } | null> {
  const dates = await loadTripTravelDates(client, tripId);
  if (!dates) return null;

  await client.query(
    `UPDATE trips
     SET start_date = $1::date,
         end_date = $2::date
     WHERE id = $3`,
    [dates.startDate, dates.endDate, tripId]
  );

  return dates;
}
