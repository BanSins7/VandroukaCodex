import { arrayMove } from "@dnd-kit/sortable";
import { addWeeks, format } from "date-fns";
import { getPublicApiBase } from "@/lib/backendUrl";
import { toDateInputValue } from "@/lib/dateUtils";
import { buildRoutePlanFromPlaces, type RouteEnhancementOptions } from "@/lib/tripLocationRouteSync";
import { resolveTripStartDate, tripDurationDaysFromTrip } from "@/lib/tripTravelDates";
import type { useTripsStore } from "@/store/tripsStore";
import type { CalendarDay, CalendarEvent } from "@/types/tripCalendar";
import type { RouteLeg, RouteStop, RouteStopType } from "@/types/tripRoute";

export function buildEmptyWeek(startDate: string, weekOffset: number): CalendarDay[] {
  const dateKey = toDateInputValue(startDate);
  if (!dateKey) return [];
  const [year, month, day] = dateKey.split("-").map(Number);
  const start = addWeeks(new Date(year, month - 1, day), weekOffset);
  return Array.from({ length: 7 }, (_, index) => ({
    date: format(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index), "yyyy-MM-dd"),
    emptyState: "add" as const,
    events: [],
  }));
}

export function clampCalendarDays(
  days: CalendarDay[],
  startDate?: string | null,
  endDate?: string | null,
): CalendarDay[] {
  const start = toDateInputValue(startDate);
  const end = toDateInputValue(endDate);
  return days.filter((day) => (!start || day.date >= start) && (!end || day.date <= end));
}

export function resolveTripWeekStart(
  trip: { startDate?: string; creationState?: { travelDates?: { departureDate?: string | null } } } | undefined,
): string {
  const resolved = resolveTripStartDate(trip as Parameters<typeof resolveTripStartDate>[0]);
  if (resolved) return resolved;
  return format(new Date(), "yyyy-MM-dd");
}

export function createCalendarEventId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `cal-manual-${crypto.randomUUID()}`;
  }
  return `cal-manual-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function parseTimeFromLine(fallback: string | undefined): number | null {
  const match = fallback?.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number.parseInt(match[1]!, 10);
  const minutes = Number.parseInt(match[2]!, 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

export function formatTimeMinutes(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function suggestDefaultTime(day: CalendarDay | undefined): string {
  if (!day || day.events.length === 0) return "10:00";
  const times = day.events
    .map((event) => parseTimeFromLine(event.lines[0]?.fallback))
    .filter((value): value is number => value !== null);
  if (times.length === 0) return "10:00";
  return formatTimeMinutes(Math.max(...times) + 60);
}

export function resolveCalendarImageSrc(image?: string): string | undefined {
  const value = image?.trim();
  if (!value) return undefined;
  if (/^(https?:\/\/|blob:|data:image\/)/i.test(value)) return value;
  // Stored catalog photos are served by the Express API. `/api/*` on the
  // Next app is not the same backend in local/prod, so normalize through the
  // same public API base used by catalog cards.
  if (value.startsWith("/api/")) {
    return `${getPublicApiBase()}${value.slice(4)}`;
  }
  return value;
}

export type NewCalendarEventKind = "activity" | "walk" | "route-stop" | "restaurant" | "fuel";

export const NEW_EVENT_KIND_OPTIONS: Array<{
  value: NewCalendarEventKind;
  labelKey: string;
}> = [
  { value: "activity", labelKey: "tripWorkspace.calendar.types.activity" },
  { value: "walk", labelKey: "tripWorkspace.calendar.types.walk" },
  { value: "route-stop", labelKey: "tripWorkspace.calendar.types.routeStop" },
  { value: "restaurant", labelKey: "tripWorkspace.calendar.types.restaurant" },
  { value: "fuel", labelKey: "tripWorkspace.calendar.types.fuel" },
];

export function isRouteCalendarEvent(event: CalendarEvent): boolean {
  return event.id.startsWith("cal-stop-");
}

export function routeStopIdFromEvent(event: CalendarEvent, tripId: string): string | null {
  const scopedPrefix = `cal-stop-${tripId}-`;
  if (event.id.startsWith(scopedPrefix)) return event.id.slice(scopedPrefix.length);
  if (event.id.startsWith("local-route-")) return event.id.slice("local-route-".length);
  return event.id.startsWith("cal-stop-") ? event.id.slice("cal-stop-".length) : null;
}

export function withCalendarEventTime(event: CalendarEvent, nextTime: string): CalendarEvent {
  const normalizedTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(nextTime) ? nextTime : "10:00";
  const lines =
    event.lines.length > 0
      ? event.lines.map((line, index) => {
          if (index !== 0) return line;
          const fallback = line.fallback?.trim() ?? "";
          const nextFallback = /(\d{1,2}):(\d{2})/.test(fallback)
            ? fallback.replace(/\d{1,2}:\d{2}/, normalizedTime)
            : fallback
              ? `${normalizedTime} • ${fallback}`
              : normalizedTime;
          return { ...line, fallback: nextFallback };
        })
      : [{ key: "", fallback: normalizedTime }];

  return { ...event, time: normalizedTime, lines };
}

export function isMovableCalendarEvent(event: CalendarEvent): boolean {
  if (event.bookingId) return false;
  if (event.id.startsWith("cal-leg-")) return false;
  if (event.id.startsWith("cal-booking-")) return false;
  if (event.type === "flight" || event.type === "transport") return false;
  return true;
}

export function buildManualEvent(
  kind: NewCalendarEventKind,
  date: string,
  title: string,
  time: string,
  notes?: string,
): CalendarEvent {
  const normalizedTime = /^\d{1,2}:\d{2}$/.test(time) ? time : "10:00";
  const lineFallback = notes?.trim() ? `${normalizedTime} • ${notes.trim()}` : normalizedTime;

  return {
    id: createCalendarEventId(),
    type: kind,
    date,
    time: normalizedTime,
    tagKey:
      kind === "walk"
        ? "tripWorkspace.calendar.tags.walk"
        : kind === "route-stop"
          ? "tripWorkspace.calendar.tags.routeStop"
          : kind === "restaurant"
            ? "tripWorkspace.calendar.tags.restaurant"
            : kind === "fuel"
              ? "tripWorkspace.calendar.tags.fuel"
              : "tripWorkspace.calendar.tags.activity",
    tagFallback:
      kind === "walk"
        ? "Walk"
        : kind === "route-stop"
          ? "Route stop"
          : kind === "restaurant"
            ? "Restaurant"
            : kind === "fuel"
              ? "Other"
              : "Activity",
    titleKey: title,
    titleFallback: title,
    lines: [{ key: "", fallback: lineFallback }],
  };
}

export function routeStopTypeForEventKind(kind: NewCalendarEventKind): RouteStopType {
  if (kind === "restaurant") return "restaurant";
  return "custom";
}

export function dayNumberFromBaseDate(baseWeekStart: string, date: string): number {
  const start = new Date(`${toDateInputValue(baseWeekStart)}T12:00:00`);
  const current = new Date(`${toDateInputValue(date)}T12:00:00`);
  const diffDays = Math.round((current.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays + 1);
}

export function routeStopFromManualEvent(
  event: CalendarEvent,
  kind: NewCalendarEventKind,
  baseWeekStart: string,
  currentStops: RouteStop[],
  pickedCoordinates: [number, number] | null,
  localizeKind: (key: string) => string,
): RouteStop | null {
  const type = routeStopTypeForEventKind(kind);
  const day = dayNumberFromBaseDate(baseWeekStart, event.date);
  if (!pickedCoordinates) return null;
  const namePrefix = localizeKind(
    kind === "walk"
      ? "tripWorkspace.calendar.manualRouteWalk"
      : kind === "restaurant"
        ? "tripWorkspace.calendar.manualRouteFood"
        : kind === "fuel"
          ? "tripWorkspace.calendar.manualRouteOther"
          : "tripWorkspace.calendar.manualRoutePoint",
  );
  return {
    id: `manual-${kind}-${event.id.replace(/^cal-manual-/, "")}`,
    type,
    day,
    time:
      parseTimeFromLine(event.lines[0]?.fallback) != null
        ? (event.lines[0]!.fallback.match(/(\d{1,2}:\d{2})/)?.[1] ?? "10:00")
        : "10:00",
    name: `${namePrefix}: ${event.titleFallback}`,
    description: event.lines[0]?.fallback ?? event.titleFallback,
    coordinates: pickedCoordinates,
    tags: [
      {
        id: kind,
        labelKey: event.tagKey,
        tone: kind === "fuel" ? "warning" : kind === "restaurant" ? "neutral" : "brand",
      },
    ],
    showStart: currentStops.length === 0,
    source: "user-choice",
    estimatedDurationMinutes: kind === "fuel" ? 20 : kind === "restaurant" ? 60 : 75,
  };
}

export function routeStopSortValue(stop: RouteStop): number {
  return stop.day * 24 * 60 + (parseTimeFromLine(stop.time) ?? 0);
}

export function rebuildRouteLegs(nextStops: RouteStop[], currentLegs: RouteLeg[]): RouteLeg[] {
  const legByPair = new Map(currentLegs.map((leg) => [`${leg.fromStopId}:${leg.toStopId}`, leg]));
  return nextStops.slice(0, -1).map((stop, index) => {
    const next = nextStops[index + 1]!;
    const previous = legByPair.get(`${stop.id}:${next.id}`) ?? currentLegs[index];
    return {
      id: previous?.id ?? `manual-leg-${stop.id}-${next.id}`,
      fromStopId: stop.id,
      toStopId: next.id,
      mode: previous?.mode ?? "drive",
      duration: previous?.duration ?? "—",
      distance: previous?.distance ?? "—",
      via: previous?.via,
      bookedBookingId: previous?.bookedBookingId,
    };
  });
}

export function buildCalendarDaysFromLocalRoute(
  trip: NonNullable<ReturnType<typeof useTripsStore.getState>["trips"][number]> | undefined,
  baseWeekStart: string,
  weekOffset: number,
  routeOptions: RouteEnhancementOptions = {},
): CalendarDay[] {
  const week = buildEmptyWeek(baseWeekStart, weekOffset);
  if (!trip) return week;

  const places =
    trip.routePoints.length > 0
      ? trip.routePoints.map((point) => ({
          id: point.id,
          name: point.name,
          description: point.description ?? "",
          coordinates: point.coordinates,
        }))
      : (trip.route?.points ?? []).map((point, index) => ({
          id: `route-point-${index}-${point.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "-")}`,
          name: point.name,
          description: point.description ?? "",
          coordinates: point.coordinates,
        }));

  if (places.length === 0) return week;

  const plan = buildRoutePlanFromPlaces(places, tripDurationDaysFromTrip(trip), routeOptions);
  const eventsByDate = new Map<string, CalendarEvent[]>();
  for (const stop of plan.stops) {
    if (stop.type === "free-day") continue;
    const date = format(
      new Date(
        new Date(baseWeekStart).getFullYear(),
        new Date(baseWeekStart).getMonth(),
        new Date(baseWeekStart).getDate() + Math.max(0, stop.day - 1),
      ),
      "yyyy-MM-dd",
    );
    const lowerName = stop.name.toLowerCase();
    const isRestaurant = stop.type === "restaurant";
    const tagKey =
      stop.type === "accommodation"
        ? "tripWorkspace.calendar.tags.hotel"
        : isRestaurant && lowerName.includes("lunch")
          ? "tripWorkspace.calendar.tags.lunch"
          : isRestaurant && lowerName.includes("dinner")
            ? "tripWorkspace.calendar.tags.dinner"
            : isRestaurant
              ? "tripWorkspace.calendar.tags.restaurant"
              : "tripWorkspace.calendar.tags.activity";
    const tagFallback =
      stop.type === "accommodation"
        ? "Hotel"
        : isRestaurant && lowerName.includes("lunch")
          ? "Lunch"
          : isRestaurant && lowerName.includes("dinner")
            ? "Dinner"
            : isRestaurant
              ? "Restaurant"
              : "Activity";
    const event: CalendarEvent = {
      id: `local-route-${stop.id}`,
      type: stop.type === "accommodation" ? "hotel" : "activity",
      date,
      time: stop.time,
      tagKey,
      tagFallback,
      titleKey: stop.name,
      titleFallback: stop.name,
      lines: [{ key: "", fallback: stop.description ? `${stop.time} • ${stop.description}` : stop.time }],
      image: stop.image,
    };
    eventsByDate.set(date, [...(eventsByDate.get(date) ?? []), event]);
  }

  return week.map((day) => {
    const events = eventsByDate.get(day.date);
    return events?.length ? { ...day, events: sortEventsChronologically(events), emptyState: undefined } : day;
  });
}

export function sortEventsChronologically(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    const aTime = parseTimeFromLine(a.time ?? a.lines[0]?.fallback) ?? 24 * 60;
    const bTime = parseTimeFromLine(b.time ?? b.lines[0]?.fallback) ?? 24 * 60;
    if (aTime !== bTime) return aTime - bTime;
    return a.id.localeCompare(b.id);
  });
}

export function mapApiDay(raw: unknown): CalendarDay {
  const day = raw as {
    date: string;
    isHighlighted?: boolean;
    is_highlighted?: boolean;
    emptyState?: "noPlans" | "add";
    empty_state?: "noPlans" | "add";
    alesyaHint?: CalendarDay["alesyaHint"];
    alesya_hint?: CalendarDay["alesyaHint"];
    events?: Array<{
      id: string;
      type: CalendarEvent["type"];
      date?: string;
      tagKey?: string;
      tag_key?: string | null;
      tagFallback?: string;
      tag?: string | null;
      titleKey?: string;
      title_key?: string | null;
      titleFallback?: string;
      title?: string;
      lines?: CalendarEvent["lines"];
      image?: string;
      booking_id?: string | null;
      time?: string;
    }>;
  };
  return {
    date: day.date,
    isHighlighted: day.isHighlighted ?? day.is_highlighted,
    emptyState: day.emptyState ?? day.empty_state ?? (day.events?.length ? undefined : "add"),
    alesyaHint: day.alesyaHint ?? day.alesya_hint,
    events: (day.events ?? []).map((event) => ({
      id: event.id,
      type: event.type,
      date: event.date ?? day.date,
      time: event.time,
      tagKey: event.tagKey ?? event.tag_key ?? `tripWorkspace.calendar.tags.${event.type}`,
      tagFallback: event.tagFallback ?? event.tag ?? event.type,
      titleKey: event.titleKey ?? event.title_key ?? event.title ?? event.id,
      titleFallback: event.titleFallback ?? event.title ?? event.id,
      lines: event.lines ?? [],
      image: resolveCalendarImageSrc(event.image),
      bookingId: event.booking_id ?? null,
    })),
  };
}

export function applyDragEnd(
  prev: CalendarDay[],
  activeEventId: string,
  overId: string,
): { next: CalendarDay[]; changed: boolean } {
  const containerDate = findEventDay(prev, activeEventId);
  if (!containerDate) return { next: prev, changed: false };

  const day = prev.find((d) => d.date === containerDate);
  if (!day) return { next: prev, changed: false };

  const dayDates = prev.map((d) => d.date);
  const ids = day.events.map((e) => e.id);
  const oldIndex = ids.indexOf(activeEventId);
  const newIndex = ids.indexOf(overId);

  if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
    return {
      next: prev.map((d) => (d.date === containerDate ? { ...d, events: arrayMove(d.events, oldIndex, newIndex) } : d)),
      changed: true,
    };
  }

  if (dayDates.includes(overId)) {
    const sourceDate = findEventDay(prev, activeEventId);
    if (sourceDate && sourceDate !== overId) {
      return {
        next: moveEventBetweenDays(prev, activeEventId, sourceDate, overId),
        changed: true,
      };
    }
  }

  return { next: prev, changed: false };
}

export function calendarEventPayload(event: CalendarEvent, date: string, position: number) {
  const titleKey = event.titleKey ?? event.titleFallback;
  const tagKey = event.tagKey ?? event.tagFallback;
  const timeMinutes = parseTimeFromLine(event.time ?? event.lines[0]?.fallback);
  return {
    id: event.id,
    date,
    type: event.type,
    title: event.titleFallback,
    title_key: titleKey.startsWith("tripWorkspace.") ? titleKey : undefined,
    tag: event.tagFallback,
    tag_key: tagKey.startsWith("tripWorkspace.") ? tagKey : undefined,
    lines: event.lines.map((line) => ({ key: line.key || "", fallback: line.fallback })),
    image: event.image,
    booking_id: event.bookingId ?? null,
    time: timeMinutes == null ? undefined : formatTimeMinutes(timeMinutes),
    position,
  };
}

export function findEventDay(days: CalendarDay[], eventId: string): string | null {
  for (const day of days) {
    if (day.events.some((e) => e.id === eventId)) return day.date;
  }
  return null;
}

export function moveEventBetweenDays(
  days: CalendarDay[],
  eventId: string,
  sourceDate: string,
  destDate: string,
): CalendarDay[] {
  if (sourceDate === destDate) return days;

  const event = days.find((d) => d.date === sourceDate)?.events.find((e) => e.id === eventId);
  if (!event) return days;

  return days.map((day) => {
    if (day.date === sourceDate) {
      const nextEvents = day.events.filter((e) => e.id !== eventId);
      return {
        ...day,
        events: nextEvents,
        emptyState: nextEvents.length === 0 ? (day.emptyState ?? "add") : undefined,
      };
    }
    if (day.date === destDate) {
      return {
        ...day,
        events: sortEventsChronologically([...day.events, { ...event, date: destDate }]),
        emptyState: undefined,
      };
    }
    return day;
  });
}
