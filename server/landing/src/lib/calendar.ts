import type { AppEvent } from "../data/eventsData";

export type CalendarDay = {
  index: number;
  year: number;
  month: number;
  date: number;
  isWeekend: boolean;
  value: Date;
};

export function localCalendarDate(value = new Date()) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12, 0, 0, 0);
}

/**
 * Payload serializes day-only values as ISO timestamps. Reading the YYYY-MM-DD
 * part avoids an accidental previous/next-day shift in browsers with another
 * timezone.
 */
export function parseCalendarDate(value: string | null | undefined) {
  if (!value) return null;
  const datePart = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (datePart) {
    const year = Number(datePart[1]);
    const month = Number(datePart[2]) - 1;
    const date = Number(datePart[3]);
    const parsed = new Date(year, month, date, 12, 0, 0, 0);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month &&
      parsed.getDate() === date
    ) {
      return parsed;
    }
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : localCalendarDate(parsed);
}

export function buildCalendarYear(year: number): CalendarDay[] {
  const days: CalendarDay[] = [];
  for (let month = 0; month < 12; month += 1) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let date = 1; date <= daysInMonth; date += 1) {
      const value = new Date(year, month, date, 12, 0, 0, 0);
      const weekday = value.getDay();
      days.push({
        index: days.length,
        year,
        month,
        date,
        isWeekend: weekday === 0 || weekday === 6,
        value,
      });
    }
  }
  return days;
}

export function calendarDayIndex(days: CalendarDay[], date: Date) {
  const index = days.findIndex(
    (day) =>
      day.year === date.getFullYear() &&
      day.month === date.getMonth() &&
      day.date === date.getDate(),
  );
  return index >= 0 ? index : 0;
}

export function eventMonthAndYear(event: AppEvent) {
  const start = parseCalendarDate(event.eventDate);
  if (start) return { month: start.getMonth(), year: start.getFullYear(), dated: true };
  return {
    month: Math.min(11, Math.max(0, Number(event.monthIndex ?? 0))),
    year: null,
    dated: false,
  };
}

export function formatEventDate(event: AppEvent, localeTag: string) {
  if (event.dateLabel?.trim()) return event.dateLabel.trim();

  const start = parseCalendarDate(event.eventDate);
  const end = parseCalendarDate(event.eventEndDate);
  if (!start) return "";

  const full = new Intl.DateTimeFormat(localeTag, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  if (!end || start.getTime() === end.getTime()) return full.format(start);

  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    const day = new Intl.DateTimeFormat(localeTag, { day: "numeric" });
    const monthYear = new Intl.DateTimeFormat(localeTag, { month: "long", year: "numeric" });
    return `${day.format(start)}–${day.format(end)} ${monthYear.format(end)}`;
  }

  return `${full.format(start)} — ${full.format(end)}`;
}
