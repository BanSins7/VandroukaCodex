import { toDateInputValue } from "@/lib/dateUtils";
import type { Trip } from "@/store/tripsStore";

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
  const fromColumn = toDateInputValue(trip?.startDate);
  if (fromColumn) return fromColumn;
  return resolveTravelDateString(trip?.creationState?.travelDates?.departureDate);
}

export function resolveTripEndDate(trip: Trip | undefined): string {
  const fromColumn = toDateInputValue(trip?.endDate);
  if (fromColumn) return fromColumn;
  return resolveTravelDateString(trip?.creationState?.travelDates?.returnDate);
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
