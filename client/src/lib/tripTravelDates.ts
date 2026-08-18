import { toDateInputValue } from "@/lib/dateUtils";
import type { Trip } from "@/store/tripsStore";
import type { RouteLegMode } from "@/types/tripRoute";
import { estimateTransportMetrics } from "@/lib/transportEstimator";

/** Parse ISO date or onboarding "auto +N days" into yyyy-MM-dd. */
export function resolveTravelDateString(value: string | null | undefined): string {
  if (!value?.trim()) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const autoMatch = value.match(/^auto\s+\+(\d+)\s+days?$/i);
  if (autoMatch) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + Number(autoMatch[1]));
    return toDateInputValue(d.toISOString()) ?? "";
  }
  return "";
}

export function resolveTripStartDate(trip: Trip | undefined): string {
  const fromCreation = resolveTravelDateString(trip?.creationState?.travelDates?.departureDate);
  if (trip?.creationState?.onboardingCompleted && fromCreation) return fromCreation;
  const fromColumn = toDateInputValue(trip?.startDate);
  return fromColumn || fromCreation;
}

export function resolveTripEndDate(trip: Trip | undefined): string {
  const fromCreation = resolveTravelDateString(trip?.creationState?.travelDates?.returnDate);
  if (trip?.creationState?.onboardingCompleted && fromCreation) return fromCreation;
  const fromColumn = toDateInputValue(trip?.endDate);
  return fromColumn || fromCreation;
}

export function tripDurationDays(startDate: string, endDate: string): number {
  if (!startDate) return 3;
  if (!endDate) return 3;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
  return Math.min(days, 14);
}

export function tripDurationDaysFromTrip(trip: Trip | undefined): number {
  const start = resolveTripStartDate(trip);
  const end = resolveTripEndDate(trip);
  if (!start) return 3;
  if (!end) return 7;
  return tripDurationDays(start, end);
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

export type SchedulableRoutePoint = {
  coordinates?: [number, number] | null;
  durationMinutes?: number | null;
};

export type ScheduledRouteSlot = {
  day: number;
  time: string;
  travelMinutesFromPrevious: number;
  visitMinutes: number;
};

function toTime(minutes: number): string {
  const safe = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function distanceKm(a?: [number, number] | null, b?: [number, number] | null): number {
  if (!a || !b) return 0;
  const [lat1, lon1] = a;
  const [lat2, lon2] = b;
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return 0;
  const r = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * s2 * s2;
  return 2 * r * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function travelMinutes(
  a: [number, number] | null | undefined,
  b: [number, number] | null | undefined,
  transportMode: RouteLegMode
): number {
  const km = distanceKm(a, b);
  if (km <= 0 || !a || !b) return 15;
  const mode: RouteLegMode = km <= 2 ? "walk" : transportMode;
  const estimate = estimateTransportMetrics(
    { lat: a[0], lon: a[1] },
    { lat: b[0], lon: b[1] },
    mode
  );
  return estimate?.durationMinutes ?? 15;
}

export function scheduleRouteSlots(
  points: SchedulableRoutePoint[],
  tripDays: number,
  transportMode: RouteLegMode = "drive"
): ScheduledRouteSlot[] {
  const days = Math.max(1, Math.min(14, Math.round(tripDays || 3)));
  const startMinutes = 9 * 60 + 30;
  const latestStart = 17 * 60 + 30;
  const dayEnd = 19 * 60;
  let day = 1;
  let cursor = startMinutes;

  return points.map((point, index) => {
    const previous = points[index - 1];
    const move = index === 0 ? 0 : travelMinutes(previous?.coordinates, point.coordinates, transportMode);
    const visit = Math.max(45, Math.min(240, point.durationMinutes ?? 120));
    const desiredDay = points.length === 1
      ? 1
      : points.length <= days
        ? Math.round((index * (days - 1)) / (points.length - 1)) + 1
        : Math.min(days, Math.floor((index * days) / points.length) + 1);

    if (desiredDay > day) {
      day = desiredDay;
      cursor = startMinutes;
    }

    const proposed = cursor + (index === 0 ? 0 : move);

    if (proposed + visit > dayEnd && day < days) {
      day += 1;
      cursor = startMinutes;
    } else {
      cursor = proposed;
    }

    const slot = {
      day,
      time: toTime(Math.min(cursor, latestStart)),
      travelMinutesFromPrevious: move,
      visitMinutes: visit,
    };
    cursor = Math.min(dayEnd, cursor + visit + 30);
    return slot;
  });
}
