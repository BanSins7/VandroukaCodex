import curatedDocument from "./curatedEvents2024.json";
import completeDocument from "./allEvents179.json";
import { localCalendarDate, parseCalendarDate } from "../lib/calendar";

export interface AppEvent {
  id: string;
  title: string;
  category: string;
  description: string;
  image: string;
  location?: string;
  price?: string;
  monthIndex?: number;
  eventDate?: string | null;
  eventEndDate?: string | null;
  dateLabel?: string;
  link?: string;
  status?: "draft" | "published" | "archived";
  verificationStatus?: string;
  organizer?: string;
  phone?: string;
  email?: string;
  contactInfo?: string;
  eventTime?: string | null;
  normalizedCategory?: string;
  officialCategory?: string;
  aliases?: string[];
  edition?: string;
  coordinatesPrecision?: string;
  researchNote?: string;
  sources?: string[];
  hasPhoto?: boolean;
  sourceRow?: number;
  sourceIndex?: number;
  sourceYear?: number;
  sourceDateRaw?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export const EVENT_CATEGORY_SOURCE = {
  active: "АКТИВНЫЙ",
  festival: "СОБЫТИЙНЫЙ",
  religious: "РЕЛИГИОЗНЫЙ",
  hunting: "ОХОТНИЧИЙ",
  educational: "ОБРАЗОВАТЕЛЬНЫЙ",
  heritage: "ИСТОРИКО-КУЛЬТУРНЫЙ",
  wellness: "ЛЕЧЕБНО-ОЗДОРОВИТЕЛЬНЫЙ",
  agritourism: "АГРОЭКОТУРИЗМ",
  gastronomy: "ГАСТРОНОМИЧЕСКИЙ",
  ecology: "ЭКОЛОГИЧЕСКИЙ",
  industrial: "ПРОМЫШЛЕННЫЙ",
} as const;
export type EventCategoryId = keyof typeof EVENT_CATEGORY_SOURCE;
export const CATEGORIES = Object.keys(EVENT_CATEGORY_SOURCE) as EventCategoryId[];

export function eventCategoryId(sourceCategory: string): EventCategoryId {
  return (
    Object.entries(EVENT_CATEGORY_SOURCE).find(([, value]) => value === sourceCategory)?.[0] ??
    "festival"
  ) as EventCategoryId;
}

/**
 * Complete verified calendar snapshot.
 *
 * The legacy curatedEvents constant remains intentionally available for
 * release QA of the original customer-supplied photo subset. The public
 * calendar itself now uses all 179 enriched events. Local photo paths must
 * be checked for real file existence; a populated URL alone is insufficient.
 */
const curatedEvents = curatedDocument.events as unknown as AppEvent[];
void curatedEvents;
const completeEvents = completeDocument.events as unknown as AppEvent[];

export const allEvents: AppEvent[] = completeEvents.map((event) => ({
  ...event,
  sourceYear: event.sourceYear ?? 2024,
  status: event.status ?? "archived",
}));

function comparableEventTitle(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("ru")
    .replace(/[«»„“”"'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Keep historic snapshot rows, apply CMS editorial changes, and append new published events.
 * An event with the same title but a different year is a distinct edition. */
export function curateCalendarEvents(source: AppEvent[]): AppEvent[] {
  const byId = new Map(source.map((event) => [event.id, event]));
  const bySourceRow = Object.fromEntries(source
    .filter((event) => Number.isInteger(event.sourceRow) && Number.isInteger(event.sourceYear)
      && (!event.eventDate || eventYear(event) === event.sourceYear))
    .map((event) => [`${event.sourceYear}:${event.sourceRow}`, event]));
  const usedIds = new Set<string>();
  const merged = allEvents.map((historic) => {
    const cms = byId.get(historic.id)
      ?? bySourceRow[`${historic.sourceYear}:${historic.sourceRow}`]
      ?? source.find((candidate) =>
      comparableEventTitle(candidate.title) === comparableEventTitle(historic.title)
      && eventYear(candidate) === eventYear(historic)
    );
    if (!cms) return historic;
    usedIds.add(cms.id);
    // Automatic CMS bootstrap imports the OLD 2024 document. It is an archive
    // fallback, not an editorial override of the verified 179-event snapshot.
    // Deliberately verified/published CMS edits may supersede that snapshot.
    const legacyCmsSeed = cms.status === "archived" && cms.verificationStatus === "historical";
    if (legacyCmsSeed) {
      return {
        ...cms,
        ...historic,
        id: historic.id,
        image: historic.image || cms.image,
      };
    }
    return {
      ...historic,
      ...cms,
      id: historic.id,
      image: cms.image || historic.image,
      status: cms.status ?? historic.status,
    };
  });
  const historicIds = new Set(allEvents.map((event) => event.id));
  for (const cms of source) {
    if (!cms.id || !cms.title?.trim() || cms.status !== "published") continue;
    if (usedIds.has(cms.id) || historicIds.has(cms.id)) continue;
    merged.push(cms);
    usedIds.add(cms.id);
  }
  return merged;
}

export function eventYear(event: AppEvent): number | null {
  const start = parseCalendarDate(event.eventDate);
  if (start) return start.getFullYear();
  const year = Number(event.sourceYear);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

export function availableEventYears(source: AppEvent[], currentYear = new Date().getFullYear()) {
  const years = new Set<number>([currentYear]);
  for (const event of source) {
    const year = eventYear(event);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

function normalizedDay(value: Date) {
  return localCalendarDate(value).getTime();
}

const MONTH_TOKEN_TO_INDEX: Array<[RegExp, number]> = [
  [/январ(?:ь|я)/giu, 0],
  [/феврал(?:ь|я)/giu, 1],
  [/март(?:а)?/giu, 2],
  [/апрел(?:ь|я)/giu, 3],
  [/ма(?:й|я)/giu, 4],
  [/июн(?:ь|я)/giu, 5],
  [/июл(?:ь|я)/giu, 6],
  [/август(?:а)?/giu, 7],
  [/сентябр(?:ь|я)/giu, 8],
  [/октябр(?:ь|я)/giu, 9],
  [/ноябр(?:ь|я)/giu, 10],
  [/декабр(?:ь|я)/giu, 11],
];

function broadMonthIndexes(event: AppEvent): number[] {
  const label = String(event.sourceDateRaw || event.dateLabel || "").toLowerCase();
  const found: Array<{ index: number; position: number }> = [];
  for (const [pattern, index] of MONTH_TOKEN_TO_INDEX) {
    pattern.lastIndex = 0;
    for (const match of label.matchAll(pattern)) {
      found.push({ index, position: match.index ?? Number.MAX_SAFE_INTEGER });
    }
  }
  found.sort((a, b) => a.position - b.position);
  const ordered = [...new Set(found.map((item) => item.index))];
  if (ordered.length >= 2 && /[-–—]/u.test(label)) {
    const first = ordered[0]!;
    const last = ordered[ordered.length - 1]!;
    if (first <= last) return Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
    return [...Array.from({ length: 12 - first }, (_, offset) => first + offset), ...Array.from({ length: last + 1 }, (_, offset) => offset)];
  }
  if (ordered.length) return ordered;
  const fallback = Number(event.monthIndex);
  return Number.isInteger(fallback) && fallback >= 0 && fallback <= 11 ? [fallback] : [];
}

function eventIntersectsMonth(event: AppEvent, year: number, monthIndex: number): boolean {
  const start = parseCalendarDate(event.eventDate);
  if (!start) {
    return eventYear(event) === year && broadMonthIndexes(event).includes(monthIndex);
  }
  const end = parseCalendarDate(event.eventEndDate) ?? start;
  const monthStart = new Date(year, monthIndex, 1);
  const monthEnd = new Date(year, monthIndex + 1, 0);
  return normalizedDay(start) <= normalizedDay(monthEnd) && normalizedDay(end) >= normalizedDay(monthStart);
}

export function eventOccursOn(event: AppEvent, selectedDate: Date) {
  const start = parseCalendarDate(event.eventDate);
  if (!start) return false;
  const end = parseCalendarDate(event.eventEndDate) ?? start;
  const target = normalizedDay(selectedDate);
  return target >= normalizedDay(start) && target <= normalizedDay(end);
}

export function filterEventsForDay(
  source: AppEvent[],
  selectedDate: Date,
  categories: EventCategoryId[] = [],
  limit = 12,
) {
  return source
    .filter((event) => {
      if (!eventOccursOn(event, selectedDate)) return false;
      return categories.length === 0 || categories.includes(eventCategoryId(event.category));
    })
    .sort((a, b) => String(a.title).localeCompare(String(b.title), "ru"))
    .slice(0, limit);
}

export function nearestEvents(
  source: AppEvent[],
  fromDate: Date,
  categories: EventCategoryId[] = [],
  limit = 12,
  selectedYear = fromDate.getFullYear(),
) {
  const from = normalizedDay(fromDate);
  return source
    .filter((event) => {
      const start = parseCalendarDate(event.eventDate);
      if (!start || start.getFullYear() !== selectedYear || normalizedDay(start) < from) return false;
      return categories.length === 0 || categories.includes(eventCategoryId(event.category));
    })
    .sort((a, b) => {
      const aDate = parseCalendarDate(a.eventDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bDate = parseCalendarDate(b.eventDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aDate - bDate || String(a.title).localeCompare(String(b.title), "ru");
    })
    .slice(0, limit);
}

/** Broad textual dates remain historical and belong to every month named by the
 * DOCX range. For example, "март-апрель" is visible in both March and April. */
export function broadDateEventsForMonth(
  source: AppEvent[],
  year: number,
  monthIndex: number,
  categories: EventCategoryId[] = [],
  limit = 12,
) {
  return source
    .filter((event) => {
      if (parseCalendarDate(event.eventDate)) return false;
      if (!eventIntersectsMonth(event, year, monthIndex)) return false;
      return categories.length === 0 || categories.includes(eventCategoryId(event.category));
    })
    .sort((a, b) => String(a.title).localeCompare(String(b.title), "ru"))
    .slice(0, limit);
}

function combineExactAndBroad(exact: AppEvent[], broad: AppEvent[], limit: number): AppEvent[] {
  if (limit <= 0) return [];
  if (!exact.length) return broad.slice(0, limit);
  if (!broad.length) return exact.slice(0, limit);

  // Reserve space for both groups so a broad event cannot disappear merely
  // because the selected day also has exact-date events.
  const exactQuota = Math.max(1, Math.ceil(limit / 2));
  const broadQuota = Math.max(1, limit - exactQuota);
  const selected = [...exact.slice(0, exactQuota), ...broad.slice(0, broadQuota)];
  const seen = new Set(selected.map((event) => event.id));
  for (const event of [...exact.slice(exactQuota), ...broad.slice(broadQuota)]) {
    if (selected.length >= limit) break;
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    selected.push(event);
  }
  return selected;
}

export function eventsForCalendarSelection(
  source: AppEvent[],
  selectedDate: Date,
  categories: EventCategoryId[] = [],
  limit = 12,
) {
  const exact = filterEventsForDay(source, selectedDate, categories, Math.max(limit, source.length));
  const broad = broadDateEventsForMonth(
    source,
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    categories,
    Math.max(limit, source.length),
  );
  if (exact.length || broad.length) {
    return {
      events: combineExactAndBroad(exact, broad, limit),
      mode: exact.length ? ("day" as const) : ("broad" as const),
    };
  }

  const nearest = nearestEvents(source, selectedDate, categories, limit, selectedDate.getFullYear());
  if (nearest.length) return { events: nearest, mode: "nearest" as const };

  return { events: [] as AppEvent[], mode: "empty" as const };
}


/** Combine current-year CMS events with historic calendar data, without
 * pretending an event from 2024 is an occurrence in 2026. Current year first. */
export function eventsForCalendarSelectionAcrossYears(
  source: AppEvent[],
  selectedDate: Date,
  categories: EventCategoryId[] = [],
  limit = 12,
) {
  const year = selectedDate.getFullYear();
  const years = [year, ...new Set(source.map(eventYear).filter((value): value is number => value != null))
    .values()].filter((value, index, list) => list.indexOf(value) === index);
  const matched: AppEvent[] = [];
  const seen = new Set<string>();
  let anyExact = false;
  for (const sourceYear of years) {
    const date = new Date(sourceYear, selectedDate.getMonth(), selectedDate.getDate(), 12);
    const exact = filterEventsForDay(source, date, categories, source.length);
    const broad = broadDateEventsForMonth(source, sourceYear, selectedDate.getMonth(), categories, source.length);
    if (exact.length) anyExact = true;
    for (const event of combineExactAndBroad(exact, broad, source.length)) {
      if (!seen.has(event.id)) { matched.push(event); seen.add(event.id); }
    }
  }
  if (matched.length) return { events: matched.slice(0, limit), mode: anyExact ? ("day" as const) : ("broad" as const) };
  for (const sourceYear of years) {
    const date = new Date(sourceYear, selectedDate.getMonth(), selectedDate.getDate(), 12);
    const selection = eventsForCalendarSelection(source, date, categories, limit);
    if (selection.events.length) return selection;
  }
  return { events: [] as AppEvent[], mode: "empty" as const };
}

export function filterEventsForMonth(
  source: AppEvent[],
  monthIndex: number,
  categories: EventCategoryId[] = [],
  limit = 12,
  selectedYear = new Date().getFullYear(),
) {
  return source
    .filter((event) => {
      if (!eventIntersectsMonth(event, selectedYear, monthIndex)) return false;
      return categories.length === 0 || categories.includes(eventCategoryId(event.category));
    })
    .sort((a, b) => {
      const aDate = parseCalendarDate(a.eventDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bDate = parseCalendarDate(b.eventDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aDate - bDate || String(a.title).localeCompare(String(b.title), "ru");
    })
    .slice(0, limit);
}

export function getEventById(id: string, source: AppEvent[] = allEvents) {
  return source.find((event) => event.id === id) ?? null;
}
