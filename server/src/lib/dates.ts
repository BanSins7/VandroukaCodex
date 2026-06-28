/** Normalize DB / ISO values to yyyy-MM-dd for API responses and calendar keys. */
export function toDateKey(value: Date | string | null | undefined): string {
  if (value == null || value === "") return "";

  if (typeof value === "string") {
    const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1]!;
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    const fallback = String(value).match(/(\d{4}-\d{2}-\d{2})/);
    return fallback?.[1] ?? "";
  }

  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Trip day index (1-based) → calendar date from trip start. */
export function calendarDateFromTripDay(startDate: string, dayNum: number): string {
  const base = new Date(`${toDateKey(startDate)}T12:00:00`);
  base.setDate(base.getDate() + Math.max(0, dayNum - 1));
  return toDateKey(base);
}

/** Parse HH:mm (or HH:mm:ss) to minutes since midnight. */
export function parseTimeMinutes(time: string): number {
  const match = time.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return 12 * 60;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Sort key: date + time as comparable number (minutes from epoch-ish base). */
export function chronologySortKey(date: string, timeMinutes: number): number {
  const day = toDateKey(date);
  const [y, m, d] = day.split("-").map(Number);
  const dayIndex = (y ?? 0) * 10000 + (m ?? 0) * 100 + (d ?? 0);
  return dayIndex * 1440 + timeMinutes;
}
