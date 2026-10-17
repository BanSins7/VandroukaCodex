"use client";

import dynamic from "next/dynamic";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { addWeeks, format, parseISO } from "date-fns";
import { be, enUS, ru, zhCN } from "date-fns/locale";
import { motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import {
  BedDouble,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plane,
  Plus,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input, Modal, SafeImage } from "@/components/ui";
import type { CalendarDay, CalendarEvent } from "@/types/tripCalendar";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { normalizeAppLocale, toDateInputValue } from "@/lib/dateUtils";
import { getPublicApiBase } from "@/lib/backendUrl";
import { resolveTripEndDate, resolveTripStartDate } from "@/lib/tripTravelDates";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useTripCalendar, useTripRoute, useTripLocations, saveTripCalendarEvent, saveTripCalendarEvents, saveTripRoute, deleteTripCalendarEvent, deleteTripBooking, removeLocationSelection, syncTripRouteFromCalendar } from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { TripCalendarSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import { buildRoutePlanFromPlaces, type RouteEnhancementOptions } from "@/lib/tripLocationRouteSync";
import { tripDurationDaysFromTrip } from "@/lib/tripTravelDates";
import type { RouteLeg, RouteStop, RouteStopType } from "@/types/tripRoute";
import styles from "./TripCalendarView.module.scss";

interface TripCalendarViewProps {
  tripId: string;
}

const DATE_LOCALES = { ru, en: enUS, be, zh: zhCN } as const;

const CalendarPointPickerMap = dynamic(
  () => import("./CalendarPointPickerMap").then((module) => ({ default: module.CalendarPointPickerMap })),
  { ssr: false }
);

/** Prefer the column under the cursor — closestCorners misses empty days beside tall cards. */
const calendarCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  return rectIntersection(args);
};

function buildEmptyWeek(startDate: string, weekOffset: number): CalendarDay[] {
  const dateKey = toDateInputValue(startDate);
  if (!dateKey) return [];
  const [year, month, day] = dateKey.split("-").map(Number);
  const start = addWeeks(new Date(year, month - 1, day), weekOffset);
  return Array.from({ length: 7 }, (_, index) => ({
    date: format(
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + index),
      "yyyy-MM-dd"
    ),
    emptyState: "add" as const,
    events: [],
  }));
}

function clampCalendarDays(days: CalendarDay[], startDate?: string | null, endDate?: string | null): CalendarDay[] {
  const start = toDateInputValue(startDate);
  const end = toDateInputValue(endDate);
  return days.filter((day) => (!start || day.date >= start) && (!end || day.date <= end));
}

function resolveTripWeekStart(trip: { startDate?: string; creationState?: { travelDates?: { departureDate?: string | null } } } | undefined): string {
  const resolved = resolveTripStartDate(trip as Parameters<typeof resolveTripStartDate>[0]);
  if (resolved) return resolved;
  return format(new Date(), "yyyy-MM-dd");
}

function createCalendarEventId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `cal-manual-${crypto.randomUUID()}`;
  }
  return `cal-manual-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function parseTimeFromLine(fallback: string | undefined): number | null {
  const match = fallback?.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number.parseInt(match[1]!, 10);
  const minutes = Number.parseInt(match[2]!, 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

function formatTimeMinutes(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function suggestDefaultTime(day: CalendarDay | undefined): string {
  if (!day || day.events.length === 0) return "10:00";
  const times = day.events
    .map((event) => parseTimeFromLine(event.lines[0]?.fallback))
    .filter((value): value is number => value !== null);
  if (times.length === 0) return "10:00";
  return formatTimeMinutes(Math.max(...times) + 60);
}

function resolveCalendarImageSrc(image?: string): string | undefined {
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

type NewCalendarEventKind = "activity" | "walk" | "route-stop" | "restaurant" | "fuel";

const NEW_EVENT_KIND_OPTIONS: Array<{
  value: NewCalendarEventKind;
  labelKey: string;
}> = [
  { value: "activity", labelKey: "tripWorkspace.calendar.types.activity" },
  { value: "walk", labelKey: "tripWorkspace.calendar.types.walk" },
  { value: "route-stop", labelKey: "tripWorkspace.calendar.types.routeStop" },
  { value: "restaurant", labelKey: "tripWorkspace.calendar.types.restaurant" },
  { value: "fuel", labelKey: "tripWorkspace.calendar.types.fuel" },
];

function eventTypeClassName(type: CalendarEvent["type"]): string {
  if (type === "flight") return styles.eventFlight;
  if (type === "hotel") return styles.eventHotel;
  return styles.eventActivity;
}

function isRouteCalendarEvent(event: CalendarEvent): boolean {
  return event.id.startsWith("cal-stop-");
}

function routeStopIdFromEvent(event: CalendarEvent, tripId: string): string | null {
  const scopedPrefix = `cal-stop-${tripId}-`;
  if (event.id.startsWith(scopedPrefix)) return event.id.slice(scopedPrefix.length);
  if (event.id.startsWith("local-route-")) return event.id.slice("local-route-".length);
  return event.id.startsWith("cal-stop-") ? event.id.slice("cal-stop-".length) : null;
}

function withCalendarEventTime(event: CalendarEvent, nextTime: string): CalendarEvent {
  const normalizedTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(nextTime) ? nextTime : "10:00";
  const lines = event.lines.length > 0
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

function isMovableCalendarEvent(event: CalendarEvent): boolean {
  if (event.bookingId) return false;
  if (event.id.startsWith("cal-leg-")) return false;
  if (event.id.startsWith("cal-booking-")) return false;
  if (event.type === "flight" || event.type === "transport") return false;
  return true;
}

function buildManualEvent(
  kind: NewCalendarEventKind,
  date: string,
  title: string,
  time: string,
  notes?: string
): CalendarEvent {
  const normalizedTime = /^\d{1,2}:\d{2}$/.test(time) ? time : "10:00";
  const lineFallback = notes?.trim()
    ? `${normalizedTime} • ${notes.trim()}`
    : normalizedTime;

  return {
    id: createCalendarEventId(),
    type: kind,
    date,
    time: normalizedTime,
    tagKey: kind === "walk"
      ? "tripWorkspace.calendar.tags.walk"
      : kind === "route-stop"
        ? "tripWorkspace.calendar.tags.routeStop"
        : kind === "restaurant"
          ? "tripWorkspace.calendar.tags.restaurant"
          : kind === "fuel"
            ? "tripWorkspace.calendar.tags.fuel"
            : "tripWorkspace.calendar.tags.activity",
    tagFallback: kind === "walk"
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

function routeStopTypeForEventKind(kind: NewCalendarEventKind): RouteStopType {
  if (kind === "restaurant") return "restaurant";
  return "custom";
}

function dayNumberFromBaseDate(baseWeekStart: string, date: string): number {
  const start = new Date(`${toDateInputValue(baseWeekStart)}T12:00:00`);
  const current = new Date(`${toDateInputValue(date)}T12:00:00`);
  const diffDays = Math.round((current.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays + 1);
}

function routeStopFromManualEvent(
  event: CalendarEvent,
  kind: NewCalendarEventKind,
  baseWeekStart: string,
  currentStops: RouteStop[],
  pickedCoordinates: [number, number] | null,
  localizeKind: (key: string) => string
): RouteStop | null {
  const type = routeStopTypeForEventKind(kind);
  const day = dayNumberFromBaseDate(baseWeekStart, event.date);
  if (!pickedCoordinates) return null;
  const namePrefix = localizeKind(
    kind === "walk" ? "tripWorkspace.calendar.manualRouteWalk"
      : kind === "restaurant" ? "tripWorkspace.calendar.manualRouteFood"
        : kind === "fuel" ? "tripWorkspace.calendar.manualRouteOther"
          : "tripWorkspace.calendar.manualRoutePoint"
  );
  return {
    id: `manual-${kind}-${event.id.replace(/^cal-manual-/, "")}`,
    type,
    day,
    time: parseTimeFromLine(event.lines[0]?.fallback) != null
      ? event.lines[0]!.fallback.match(/(\d{1,2}:\d{2})/)?.[1] ?? "10:00"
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

function routeStopSortValue(stop: RouteStop): number {
  return stop.day * 24 * 60 + (parseTimeFromLine(stop.time) ?? 0);
}

function rebuildRouteLegs(nextStops: RouteStop[], currentLegs: RouteLeg[]): RouteLeg[] {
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

function buildCalendarDaysFromLocalRoute(
  trip: NonNullable<ReturnType<typeof useTripsStore.getState>["trips"][number]> | undefined,
  baseWeekStart: string,
  weekOffset: number,
  routeOptions: RouteEnhancementOptions = {}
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
        new Date(baseWeekStart).getDate() + Math.max(0, stop.day - 1)
      ),
      "yyyy-MM-dd"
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
    return events?.length
      ? { ...day, events: sortEventsChronologically(events), emptyState: undefined }
      : day;
  });
}

function sortEventsChronologically(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    const aTime = parseTimeFromLine(a.time ?? a.lines[0]?.fallback) ?? 24 * 60;
    const bTime = parseTimeFromLine(b.time ?? b.lines[0]?.fallback) ?? 24 * 60;
    if (aTime !== bTime) return aTime - bTime;
    return a.id.localeCompare(b.id);
  });
}

function mapApiDay(raw: unknown): CalendarDay {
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

function applyDragEnd(
  prev: CalendarDay[],
  activeEventId: string,
  overId: string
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
      next: prev.map((d) =>
        d.date === containerDate ? { ...d, events: arrayMove(d.events, oldIndex, newIndex) } : d
      ),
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

function calendarEventPayload(event: CalendarEvent, date: string, position: number) {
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

async function persistCalendarDays(tripId: string, days: CalendarDay[], dates: Iterable<string>) {
  await ensureTripOnServer(tripId);
  const uniqueDates = [...new Set(dates)];
  const events: Record<string, unknown>[] = [];
  for (const date of uniqueDates) {
    const day = days.find((d) => d.date === date);
    if (!day) continue;
    day.events.forEach((event, position) => {
      events.push(calendarEventPayload(event, day.date, position));
    });
  }
  if (events.length > 0) await saveTripCalendarEvents(tripId, events);
  await syncTripRouteFromCalendar(tripId);
  dispatchItineraryUpdated(tripId);
}

function findEventDay(days: CalendarDay[], eventId: string): string | null {
  for (const day of days) {
    if (day.events.some((e) => e.id === eventId)) return day.date;
  }
  return null;
}

function moveEventBetweenDays(
  days: CalendarDay[],
  eventId: string,
  sourceDate: string,
  destDate: string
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
        emptyState: nextEvents.length === 0 ? day.emptyState ?? "add" : undefined,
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

function EventCardContent({ event }: { event: CalendarEvent }) {
  const { t } = useTranslation();
  const isRestaurant =
    event.tagKey.includes("restaurant") ||
    event.tagKey.includes("lunch") ||
    event.tagKey.includes("dinner") ||
    event.tagKey.includes("breakfast");
  const TypeIcon =
    event.type === "flight"
      ? Plane
      : event.type === "hotel"
        ? BedDouble
        : isRestaurant
          ? UtensilsCrossed
          : null;

  return (
    <>
      {event.image && (
        <div className={styles.eventImageWrap}>
          <SafeImage
            src={resolveCalendarImageSrc(event.image)}
            alt={t(event.titleKey, event.titleFallback)}
            fill
            className={styles.eventImage}
          />
        </div>
      )}

      <div className={styles.eventBody}>
        <div className={styles.eventTagRow}>
          <span className={styles.eventTag}>{t(event.tagKey, event.tagFallback)}</span>
          {TypeIcon && <TypeIcon size={14} aria-hidden className={styles.eventTypeIcon} />}
        </div>
        <h3 className={styles.eventTitle}>{t(event.titleKey, event.titleFallback)}</h3>
        {event.lines.map((line) => (
          <p key={line.key} className={styles.eventLine}>
            {t(line.key, line.fallback)}
          </p>
        ))}
      </div>
    </>
  );
}

function SortableEventCard({
  event,
  onOpen,
  onDelete,
  isDragOverlay,
  disabled,
}: {
  event: CalendarEvent;
  onOpen: (event: CalendarEvent) => void;
  onDelete: (event: CalendarEvent) => void;
  isDragOverlay?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: event.id,
    disabled,
  });
  const didDragRef = useRef(false);

  useEffect(() => {
    if (isDragging) didDragRef.current = true;
  }, [isDragging]);

  const style = {
    transform: transform ? CSS.Transform.toString(transform) : undefined,
    transition: isDragging ? transition : undefined,
  };

  const handleClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    onOpen(event);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={styles.eventCardWrap}
    >
      <article
        className={cn(
          styles.eventCard,
          eventTypeClassName(event.type),
          disabled && styles.eventCardStatic,
          isDragging && styles.eventCardDragging,
          isDragOverlay && styles.eventCardOverlay
        )}
        onClick={handleClick}
      >
        {!isDragOverlay && (
          <button
            type="button"
            className={styles.eventDelete}
            aria-label={t("tripWorkspace.calendar.deleteEvent")}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
              onDelete(event);
            }}
          >
            <X size={14} aria-hidden />
          </button>
        )}
        {!disabled && (
          <button type="button" className={styles.eventDragHandle} {...attributes} {...listeners} aria-label={t("tripWorkspace.calendar.dragToReorder", "Переместить событие")} onClick={(e) => e.stopPropagation()}>
            <GripVertical size={17} aria-hidden />
          </button>
        )}
        <EventCardContent event={event} />
      </article>
    </div>
  );
}

function DayDropZone({
  day,
  selectedDate,
  dateLocale,
  isDragging,
  onSelectDay,
  onAdd,
  onOpenEvent,
  onDeleteEvent,
  onAlesya,
}: {
  day: CalendarDay;
  selectedDate: string | null;
  dateLocale: typeof ru;
  isDragging: boolean;
  onSelectDay: (date: string) => void;
  onAdd: (date: string) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (event: CalendarEvent) => void;
  onAlesya: () => void;
}) {
  const { t } = useTranslation();
  const { over } = useDndContext();
  const { setNodeRef, isOver } = useDroppable({ id: day.date });
  const date = parseISO(day.date);
  const dayLabel = format(date, "EEE", { locale: dateLocale }).toUpperCase();
  const dayNumber = format(date, "d");
  const isSelected = selectedDate === day.date;
  const isDropTarget =
    isOver ||
    over?.id === day.date ||
    (over?.id != null && day.events.some((event) => event.id === over.id));

  return (
    <section
      className={cn(
        styles.dayColumn,
        day.isHighlighted && styles.dayColumnHighlighted,
        isSelected && styles.dayColumnSelected,
        isDropTarget && styles.dayColumnDropTarget
      )}
    >
      <button
        type="button"
        className={styles.dayHeader}
        onClick={() => onSelectDay(day.date)}
        aria-pressed={isSelected}
      >
        <span className={styles.dayName}>{dayLabel}</span>
        <span className={styles.dayNumber}>{dayNumber}</span>
      </button>

      <div className={styles.dayBody}>
        <div ref={setNodeRef} className={styles.dayDropArea}>
          <SortableContext
            id={day.date}
            items={day.events.map((e) => e.id)}
            strategy={verticalListSortingStrategy}
          >
            {day.events.length > 0 ? (
              <div className={styles.eventList}>
                {day.events.map((event) => (
                  <SortableEventCard
                    key={event.id}
                    event={event}
                    onOpen={onOpenEvent}
                    onDelete={onDeleteEvent}
                    disabled={!isMovableCalendarEvent(event)}
                  />
                ))}
              </div>
            ) : (
              <button
                type="button"
                className={cn(
                  styles.dropPlaceholder,
                  isDragging && styles.dropPlaceholderActive,
                  day.emptyState === "noPlans" && styles.dropPlaceholderMuted
                )}
                onClick={() => !isDragging && onAdd(day.date)}
                disabled={isDragging}
              >
                {isDragging ? (
                  <span className={styles.dropHint}>
                    {t("tripWorkspace.calendar.dropHere")}
                  </span>
                ) : day.emptyState === "noPlans" ? (
                  <>
                    <span>{t("tripWorkspace.calendar.noPlans")}</span>
                    <span className={styles.emptyStateHint}>
                      {t("tripWorkspace.calendar.tapToAdd")}
                    </span>
                  </>
                ) : (
                  <>
                    <Plus size={18} aria-hidden />
                    <span className={styles.addSlotLabel}>
                      {t("tripWorkspace.calendar.addEvent")}
                    </span>
                  </>
                )}
              </button>
            )}
            {day.events.length > 0 && !isDragging && (
              <button
                type="button"
                className={styles.addEventBtn}
                onClick={() => onAdd(day.date)}
                aria-label={t("tripWorkspace.calendar.addEvent")}
              >
                <Plus size={14} aria-hidden />
                <span>{t("tripWorkspace.calendar.addEvent")}</span>
              </button>
            )}
          </SortableContext>
        </div>

        {day.alesyaHint && (
          <button type="button" className={styles.alesyaPill} onClick={onAlesya}>
            <UtensilsCrossed size={14} aria-hidden />
            {t(day.alesyaHint.key, day.alesyaHint.fallback)}
          </button>
        )}
      </div>
    </section>
  );
}

export function TripCalendarView({ tripId }: TripCalendarViewProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const dateLocale = DATE_LOCALES[normalizeAppLocale(i18n.language)];
  const skipCoordinatesLabel = { ru: "Пропустить", be: "Прапусціць", en: "Skip", zh: "跳过" }[normalizeAppLocale(i18n.language)];
  const { isGuest } = useAuthStore();
  const { ensureAuth, gate } = useAuthGate(
    t("tripWorkspace.calendar.guestCreateHint")
  );
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  const [weekOffset, setWeekOffset] = useState(0);
  const baseWeekStart = resolveTripWeekStart(trip);
  const configuredTripEndDate = resolveTripEndDate(trip) || undefined;
  const { data: apiRoute, refetch: refetchRoute } = useTripRoute(isGuest ? "" : tripId);
  const { data: apiLocations, refetch: refetchLocations } = useTripLocations(isGuest ? "" : tripId);
  const routeStops = useMemo(() => ((apiRoute?.stops ?? []) as RouteStop[]), [apiRoute]);
  const routeLegs = useMemo(() => ((apiRoute?.legs ?? []) as RouteLeg[]), [apiRoute]);
  const routeEndDate = useMemo(() => {
    const dateKey = toDateInputValue(baseWeekStart);
    if (!dateKey || routeStops.length === 0) return undefined;
    const maxDay = routeStops.reduce((max, stop) => Math.max(max, Math.max(1, stop.day || 1)), 1);
    const [year, month, day] = dateKey.split("-").map(Number);
    return format(new Date(year, month - 1, day + maxDay - 1), "yyyy-MM-dd");
  }, [baseWeekStart, routeStops]);
  const tripEndDate = configuredTripEndDate && routeEndDate
    ? (configuredTripEndDate > routeEndDate ? configuredTripEndDate : routeEndDate)
    : configuredTripEndDate ?? routeEndDate;
  const weekStart = useMemo(() => {
    const dateKey = toDateInputValue(baseWeekStart);
    if (!dateKey) return new Date();
    const [year, month, day] = dateKey.split("-").map(Number);
    return addWeeks(new Date(year, month - 1, day), weekOffset);
  }, [baseWeekStart, weekOffset]);
  const weekEnd = useMemo(
    () => format(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6), "yyyy-MM-dd"),
    [weekStart]
  );
  const queryWeekEnd = tripEndDate && tripEndDate < weekEnd ? tripEndDate : weekEnd;
  const { data: apiCalendar, isLoading, hasLoaded, refetch } = useTripCalendar(
    tripId,
    format(weekStart, "yyyy-MM-dd"),
    queryWeekEnd
  );
  const routePickerCoordinates = useMemo(
    () => routeStops
      .filter((stop) => stop.type !== "free-day")
      .map((stop) => stop.coordinates)
      .filter((point): point is [number, number] => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) && point[0] !== 0 && point[1] !== 0),
    [routeStops]
  );
  const selectedLocations = useMemo(() => ((apiLocations?.selected ?? []) as Array<{
    selectionId: string;
    id: string;
    revision: number;
  }>), [apiLocations]);
  const [days, setDays] = useState<CalendarDay[]>(() =>
    clampCalendarDays(buildEmptyWeek(baseWeekStart, 0), baseWeekStart, tripEndDate)
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [selectedEventTime, setSelectedEventTime] = useState("10:00");
  const [savingSelectedEvent, setSavingSelectedEvent] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [direction, setDirection] = useState(0);
  const [addEventOpen, setAddEventOpen] = useState(false);
  const [addEventDate, setAddEventDate] = useState<string | null>(null);
  const [addEventTitle, setAddEventTitle] = useState("");
  const [addEventKind, setAddEventKind] = useState<NewCalendarEventKind>("activity");
  const [addEventTime, setAddEventTime] = useState("10:00");
  const [addEventNotes, setAddEventNotes] = useState("");
  const [addEventMapStep, setAddEventMapStep] = useState(false);
  const [addEventCoordinates, setAddEventCoordinates] = useState<[number, number] | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const dragSnapshotRef = useRef<{ eventId: string; date: string; position: number } | null>(null);

  const routeEnhancementOptions = useMemo(() => {
    const creation = trip?.creationState;
    const creationTravelers =
      1 + (creation?.selectedFriends?.length ?? 0) + (creation?.emailInvites?.length ?? 0);
    const memberTravelers = trip?.members?.length ?? 0;
    return {
      travelerCount: Math.max(1, creationTravelers, memberTravelers),
      budgetAmount: creation?.budgetAmount ?? trip?.totalBudget ?? 0,
      budgetCurrency: creation?.budgetCurrency ?? trip?.currency ?? "BYN",
      budgetAllocation: creation?.budgetAllocation,
      preferredTransport: creation?.transport?.preferredTransport,
      startDate:
        resolveTripStartDate(trip) ||
        creation?.travelDates?.startDate ||
        undefined,
      endDate:
        resolveTripEndDate(trip) ||
        creation?.travelDates?.endDate ||
        undefined,
    };
  }, [trip]);

  useEffect(() => {
    const onCalendarRefresh = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId?: string }>).detail;
      if (detail?.tripId === tripId) void refetch();
    };
    window.addEventListener("trip-route-updated", onCalendarRefresh);
    window.addEventListener("trip-calendar-updated", onCalendarRefresh);
    return () => {
      window.removeEventListener("trip-route-updated", onCalendarRefresh);
      window.removeEventListener("trip-calendar-updated", onCalendarRefresh);
    };
  }, [refetch, tripId]);

  useEffect(() => {
    if (!apiCalendar) {
      setDays(clampCalendarDays(buildEmptyWeek(baseWeekStart, weekOffset), baseWeekStart, tripEndDate));
      setSelectedDate(null);
      return;
    }
    const apiDays = (apiCalendar.days ?? []).map(mapApiDay);
    const hasApiEvents = apiDays.some((day) => day.events.length > 0);
    if (!hasApiEvents) {
      setDays(
        clampCalendarDays(
          isGuest
            ? buildCalendarDaysFromLocalRoute(trip, baseWeekStart, weekOffset, routeEnhancementOptions)
            : buildEmptyWeek(baseWeekStart, weekOffset),
          baseWeekStart,
          tripEndDate
        )
      );
      setSelectedDate(null);
      return;
    }
    const byDate = new Map(apiDays.map((day) => [day.date, day]));
    setDays(
      clampCalendarDays(
        buildEmptyWeek(baseWeekStart, weekOffset).map((day) => byDate.get(day.date) ?? day),
        baseWeekStart,
        tripEndDate
      )
    );
    setSelectedDate(null);
  }, [apiCalendar, baseWeekStart, isGuest, routeEnhancementOptions, trip, tripEndDate, weekOffset]);

  const monthLabel = format(weekStart, "LLLL yyyy", { locale: dateLocale });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );

  const href = useCallback(
    (section: string, query?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${query ? `?${query}` : ""}`, locale),
    [locale, tripId]
  );

  // With phone navigation buttons hidden, an edge swipe moves between weeks.
  const weekSwipeRef = useRef<{ x: number; y: number; atStart: boolean; atEnd: boolean } | null>(null);

  const handleToday = () => {
    setDirection(0);
    setWeekOffset(0);
  };

  const canGoPrev = weekOffset > 0;
  const canGoNext = !tripEndDate || weekEnd < tripEndDate;

  const handlePrev = () => {
    if (!canGoPrev) return;
    setDirection(-1);
    setWeekOffset((v) => v - 1);
  };

  const handleNext = () => {
    if (!canGoNext) return;
    setDirection(1);
    setWeekOffset((v) => v + 1);
  };

  const handleAdd = (date: string) => {
    ensureAuth(() => {
      const day = days.find((d) => d.date === date);
      setSelectedDate(date);
      setAddEventDate(date);
      setAddEventTitle(t("tripWorkspace.calendar.defaultEventTitle"));
      setAddEventKind("activity");
      setAddEventTime(suggestDefaultTime(day));
      setAddEventNotes("");
      setAddEventMapStep(false);
      setAddEventCoordinates(null);
      setAddEventOpen(true);
    });
  };

  const handleCloseAddEvent = () => {
    if (savingEvent) return;
    setAddEventOpen(false);
    setAddEventDate(null);
    setAddEventMapStep(false);
    setAddEventCoordinates(null);
  };

  const handleSaveNewEvent = async (skipCoordinates = false) => {
    if (!addEventDate) return;
    const title = addEventTitle.trim();
    if (!title) {
      showToast.error(t("tripWorkspace.calendar.titleRequired"));
      return;
    }

    const addsRoutePoint = true;
    if (addsRoutePoint && !addEventMapStep && !skipCoordinates) {
      setAddEventMapStep(true);
      setAddEventCoordinates(null);
      return;
    }
    if (addsRoutePoint && !addEventCoordinates && !skipCoordinates) {
      showToast.info(t("tripWorkspace.calendar.mapPointRequired"));
      return;
    }

    const event = buildManualEvent(addEventKind, addEventDate, title, addEventTime, addEventNotes);
    const previousDays = days;

    setDays((prev) =>
      prev.map((day) =>
        day.date === addEventDate
          ? {
              ...day,
              events: sortEventsChronologically([...day.events, event]),
              emptyState: undefined,
            }
          : day
      )
    );
    setAddEventOpen(false);
    setAddEventDate(null);
    setAddEventMapStep(false);

    if (isGuest) {
      showToast.success(t("tripWorkspace.calendar.eventCreated"));
      return;
    }

    setSavingEvent(true);
    try {
      await ensureTripOnServer(tripId);
      const sortedDay = sortEventsChronologically([
        ...(previousDays.find((d) => d.date === addEventDate)?.events ?? []),
        event,
      ]);
      const position = sortedDay.findIndex((item) => item.id === event.id);
      const routeStop = routeStopFromManualEvent(
        event,
        addEventKind,
        baseWeekStart,
        routeStops,
        addEventCoordinates,
        t
      );
      if (routeStop) {
        const nextStops = [...routeStops, routeStop]
          .sort((a, b) => routeStopSortValue(a) - routeStopSortValue(b));
        await saveTripRoute(tripId, {
          stops: nextStops.map((stop, index) => ({ ...stop, showStart: index === 0 })),
          legs: rebuildRouteLegs(nextStops, routeLegs),
        });
        // Delete the manual event after route save — the route rebuild creates
        // a cal-stop-* event for the new stop, so keeping the cal-manual-*
        // would create a duplicate in the calendar.
        try {
          await deleteTripCalendarEvent(tripId, event.id);
        } catch (err) {
          console.warn("[trip-calendar] failed to clean up manual event after route save", err);
        }
        await refetchRoute();
      } else {
        await saveTripCalendarEvent(tripId, calendarEventPayload(event, addEventDate, position));
        await syncTripRouteFromCalendar(tripId);
      }
      dispatchItineraryUpdated(tripId);
      void refetch();
      showToast.success(t("tripWorkspace.calendar.eventCreated"));
    } catch {
      setDays(previousDays);
      showToast.error(t("tripWorkspace.calendar.createEventError"));
    } finally {
      setSavingEvent(false);
    }
  };

  const handleAlesya = () => {
    router.push(href("assistant"));
  };

  const handleOpenEvent = (event: CalendarEvent) => {
    setSelectedEvent(event);
    const parsedTime = parseTimeFromLine(event.time ?? event.lines[0]?.fallback);
    setSelectedEventTime(parsedTime == null ? "10:00" : formatTimeMinutes(parsedTime));
  };

  const handleSaveSelectedEventTime = async () => {
    if (!selectedEvent || savingSelectedEvent) return;
    const previousSelectedEvent = selectedEvent;
    const updatedEvent = withCalendarEventTime(selectedEvent, selectedEventTime);
    const previousDays = days;
    const nextDays = days.map((day) =>
      day.date === updatedEvent.date
        ? {
            ...day,
            events: sortEventsChronologically(
              day.events.map((event) => (event.id === updatedEvent.id ? updatedEvent : event))
            ),
          }
        : day
    );
    const updatedDay = nextDays.find((day) => day.date === updatedEvent.date);
    const position = updatedDay?.events.findIndex((event) => event.id === updatedEvent.id) ?? 0;

    setDays(nextDays);
    setSelectedEvent(updatedEvent);

    if (isGuest) {
      showToast.success(t("tripWorkspace.calendar.timeUpdated"));
      return;
    }

    setSavingSelectedEvent(true);
    try {
      await ensureTripOnServer(tripId);
      await saveTripCalendarEvent(
        tripId,
        calendarEventPayload(updatedEvent, updatedEvent.date, Math.max(0, position))
      );
      await syncTripRouteFromCalendar(tripId);
      await Promise.all([refetch(), refetchRoute()]);
      dispatchItineraryUpdated(tripId);
      showToast.success(t("tripWorkspace.calendar.timeUpdated"));
    } catch {
      setDays(previousDays);
      setSelectedEvent(previousSelectedEvent);
      showToast.error(t("tripWorkspace.calendar.saveError"));
    } finally {
      setSavingSelectedEvent(false);
    }
  };

  const handleDeleteEvent = async (event: CalendarEvent) => {
    const previousDays = days;
    setDays((current) => current.map((day) => {
      const events = day.events.filter((item) => item.id !== event.id);
      return {
        ...day,
        events,
        emptyState: events.length === 0 ? day.emptyState ?? "add" : undefined,
      };
    }));
    setSelectedEvent((current) => current?.id === event.id ? null : current);

    if (isGuest) {
      showToast.success(t("tripWorkspace.calendar.eventDeleted"));
      return;
    }

    try {
      await ensureTripOnServer(tripId);
      const routeStopId = routeStopIdFromEvent(event, tripId);
      const routeStop = routeStopId
        ? routeStops.find((stop) => stop.id === routeStopId)
        : undefined;
      const catalogId = routeStop?.placeId ?? routeStop?.place_id;
      const selection = catalogId
        ? selectedLocations.find((item) => item.id === catalogId)
        : undefined;

      if (event.bookingId) {
        await deleteTripBooking(tripId, event.bookingId);
      } else if (selection) {
        await removeLocationSelection(tripId, selection.selectionId, selection.revision);
      } else if (routeStop) {
        const nextStops = routeStops.filter((stop) => stop.id !== routeStop.id);
        await saveTripRoute(tripId, {
          stops: nextStops.map((stop, index) => ({ ...stop, showStart: index === 0 })),
          legs: rebuildRouteLegs(nextStops, routeLegs),
        });
      } else {
        await deleteTripCalendarEvent(tripId, event.id);
      }

      await Promise.all([refetch(), refetchRoute(), refetchLocations()]);
      dispatchItineraryUpdated(tripId);
      showToast.success(t("tripWorkspace.calendar.eventDeleted"));
    } catch {
      setDays(previousDays);
      showToast.error(t("tripWorkspace.calendar.deleteEventError"));
    }
  };

  const handleEventAction = () => {
    if (!selectedEvent) return;
    if (selectedEvent.type === "flight") {
      router.push(href("route"));
      setSelectedEvent(null);
      return;
    }
    if (
      selectedEvent.type === "activity" ||
      selectedEvent.type === "walk" ||
      selectedEvent.type === "route-stop" ||
      selectedEvent.type === "restaurant" ||
      selectedEvent.type === "fuel" ||
      isRouteCalendarEvent(selectedEvent)
    ) {
      const stopId = routeStopIdFromEvent(selectedEvent, tripId);
      router.push(href("route", stopId ? `focusStop=${encodeURIComponent(stopId)}` : undefined));
      setSelectedEvent(null);
      return;
    }
    showToast.info(t("tripWorkspace.calendar.hotelDetailsSoon"));
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    const activeEventId = String(active.id);
    const date = findEventDay(days, activeEventId);
    if (!date) return;
    const day = days.find((d) => d.date === date);
    const event = day?.events.find((item) => item.id === activeEventId);
    if (!event || !isMovableCalendarEvent(event)) return;
    setActiveId(activeEventId);
    const position = day?.events.findIndex((e) => e.id === activeEventId) ?? 0;
    dragSnapshotRef.current = { eventId: activeEventId, date, position };
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const overId = String(over.id);
    const activeEventId = String(active.id);
    const activeDate = findEventDay(days, activeEventId);
    const activeEvent = days.find((day) => day.date === activeDate)?.events.find((event) => event.id === activeEventId);
    if (!activeEvent || !isMovableCalendarEvent(activeEvent)) return;

    setDays((prev) => {
      const dayDates = prev.map((d) => d.date);
      const sourceDate = findEventDay(prev, activeEventId);
      const destDate = dayDates.includes(overId) ? overId : findEventDay(prev, overId);
      if (!sourceDate || !destDate || sourceDate === destDate) return prev;
      return moveEventBetweenDays(prev, activeEventId, sourceDate, destDate);
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const activeEventId = String(active.id);
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = null;
    setActiveId(null);
    if (!over) return;
    if (!snapshot) return;

    const overId = String(over.id);
    const { next, changed } = applyDragEnd(days, activeEventId, overId);
    const finalDays = changed ? next : days;
    const finalDate = findEventDay(finalDays, activeEventId);
    const finalDay = finalDays.find((day) => day.date === finalDate);
    const finalPosition = finalDay?.events.findIndex((event) => event.id === activeEventId) ?? -1;
    const didMove = Boolean(
      finalDate &&
      finalPosition >= 0 &&
      (snapshot.date !== finalDate || snapshot.position !== finalPosition)
    );

    setDays(finalDays);
    if (!didMove || !finalDate) return;

    if (!isGuest) {
      const datesToPersist = new Set<string>([snapshot.date, finalDate]);
      void persistCalendarDays(tripId, finalDays, datesToPersist)
        .then(async () => {
          // Calendar is allowed to reverse-sync the canonical route. Refresh
          // both views immediately so a card drag changes route order, legs
          // and map numbering without waiting for another navigation/reload.
          await Promise.all([refetch(), refetchRoute(), refetchLocations()]);
          showToast.success(t("tripWorkspace.calendar.eventMoved"));
        })
        .catch(() => {
          showToast.error(t("tripWorkspace.calendar.saveError"));
          void Promise.all([refetch(), refetchRoute(), refetchLocations()]);
        });
    } else {
      showToast.info(t("tripWorkspace.calendar.guestDragHint"));
    }
  };

  const activeEvent = activeId
    ? days.flatMap((d) => d.events).find((e) => e.id === activeId) ?? null
    : null;

  if (isLoading && !hasLoaded) {
    return <TripCalendarSkeleton />;
  }

  return (
    <div className={styles.root} data-trip-id={tripId} data-dragging={activeId ? "" : undefined}>
      <header className={styles.header}>
        <motion.h1
          key={monthLabel}
          className={styles.monthTitle}
          initial={{ opacity: 0, y: direction * 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
        >
          {monthLabel}
        </motion.h1>
        <div className={styles.headerActions} data-alesya-target="calendar-nav">
          <motion.button
            type="button"
            className={styles.navBtn}
            onClick={handlePrev}
            disabled={!canGoPrev}
            aria-label={t("common.previous")}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
          >
            <ChevronLeft size={18} />
          </motion.button>
          <Button size="sm" variant="outline" onClick={handleToday}>
            {t("tripWorkspace.calendar.today")}
          </Button>
          <motion.button
            type="button"
            className={styles.navBtn}
            onClick={handleNext}
            disabled={!canGoNext}
            aria-label={t("common.next")}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
          >
            <ChevronRight size={18} />
          </motion.button>
        </div>
      </header>

      <DndContext
        sensors={sensors}
        collisionDetection={calendarCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div
          key={weekOffset}
          className={styles.weekGrid}
          onTouchStart={(event) => {
            if (!window.matchMedia("(max-width: 480px)").matches || activeId) return;
            const touch = event.touches[0];
            const grid = event.currentTarget;
            if (!touch) return;
            weekSwipeRef.current = {
              x: touch.clientX, y: touch.clientY,
              atStart: grid.scrollLeft <= 5,
              atEnd: grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 5,
            };
          }}
          onTouchEnd={(event) => {
            const start = weekSwipeRef.current;
            weekSwipeRef.current = null;
            const touch = event.changedTouches[0];
            if (!touch || !start || activeId) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) < 85 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
            if (dx < 0 && start.atEnd) handleNext();
            else if (dx > 0 && start.atStart) handlePrev();
          }}
          role="region"
          aria-label={monthLabel}
          tabIndex={0}
          data-alesya-target="calendar-grid"
          style={{ "--calendar-columns": Math.max(1, days.length) } as CSSProperties}
        >
          {days.map((day) => (
            <DayDropZone
              key={day.date}
              day={day}
              selectedDate={selectedDate}
              dateLocale={dateLocale}
              isDragging={activeId !== null}
              onSelectDay={setSelectedDate}
              onAdd={handleAdd}
              onOpenEvent={handleOpenEvent}
              onDeleteEvent={(event) => void handleDeleteEvent(event)}
              onAlesya={handleAlesya}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }}>
          {activeEvent ? (
            <article
              className={cn(
                styles.eventCard,
                styles.eventCardOverlay,
                eventTypeClassName(activeEvent.type)
              )}
            >
              <EventCardContent event={activeEvent} />
            </article>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Modal
        open={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
        title={
          selectedEvent
            ? t(selectedEvent.tagKey, selectedEvent.tagFallback)
            : undefined
        }
        subtitle={
          selectedEvent
            ? format(parseISO(selectedEvent.date), "EEEE, d MMMM", { locale: dateLocale })
            : undefined
        }
        footer={
          selectedEvent ? (
            <div className={styles.modalActions}>
              <Button variant="outline" onClick={() => setSelectedEvent(null)} disabled={savingSelectedEvent}>
                {t("common.close")}
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleSaveSelectedEventTime()}
                disabled={savingSelectedEvent}
              >
                {savingSelectedEvent ? t("common.saving") : t("tripWorkspace.calendar.saveTime")}
              </Button>
              {(selectedEvent.type === "flight" ||
                selectedEvent.type === "activity" ||
                selectedEvent.type === "walk" ||
                selectedEvent.type === "route-stop" ||
                selectedEvent.type === "restaurant" ||
                selectedEvent.type === "fuel" ||
                isRouteCalendarEvent(selectedEvent)) && (
                <Button onClick={handleEventAction} disabled={savingSelectedEvent}>
                  {t("tripWorkspace.calendar.openRoute")}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {selectedEvent && (
          <div className={styles.modalEvent}>
            <article
              className={cn(
                styles.eventCard,
                styles.eventCardStatic,
                styles[`event${selectedEvent.type.charAt(0).toUpperCase()}${selectedEvent.type.slice(1)}`]
              )}
            >
              <EventCardContent event={selectedEvent} />
            </article>
            <div className={styles.eventTimeEditor}>
              <Input
                label={t("tripWorkspace.calendar.createEventTimeLabel")}
                type="time"
                value={selectedEventTime}
                onChange={(event) => setSelectedEventTime(event.target.value || "10:00")}
                disabled={savingSelectedEvent}
              />
              <p>{t("tripWorkspace.calendar.timeEditHint")}</p>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={addEventOpen}
        onClose={handleCloseAddEvent}
        title={t("tripWorkspace.calendar.createEventTitle")}
        subtitle={
          addEventDate
            ? format(parseISO(addEventDate), "EEEE, d MMMM", { locale: dateLocale })
            : undefined
        }
        footer={
          <div className={styles.modalActions}>
            <Button
              variant="outline"
              onClick={() => {
                if (addEventMapStep) {
                  setAddEventMapStep(false);
                  setAddEventCoordinates(null);
                  return;
                }
                handleCloseAddEvent();
              }}
              disabled={savingEvent}
            >
              {addEventMapStep ? t("common.back") : t("common.cancel")}
            </Button>
            {addEventMapStep && (
              <Button variant="outline" onClick={() => void handleSaveNewEvent(true)} disabled={savingEvent}>
                {skipCoordinatesLabel}
              </Button>
            )}
            <Button
              className={styles.addEventSaveButton}
              onClick={() => void handleSaveNewEvent()}
              disabled={savingEvent || (addEventMapStep && !addEventCoordinates)}
            >
              {addEventMapStep ? t("common.confirm") : t("tripWorkspace.calendar.createEventSave")}
            </Button>
          </div>
        }
      >
        {addEventMapStep ? (
          <div className={styles.mapPickerStep}>
            <p className={styles.mapPickerHint}>{t("tripWorkspace.calendar.mapPointHint")}</p>
            <CalendarPointPickerMap
              routeCoordinates={routePickerCoordinates}
              selected={addEventCoordinates}
              onSelect={setAddEventCoordinates}
            />
            {addEventCoordinates ? (
              <p className={styles.mapPickerCoordinates}>
                {addEventCoordinates[0].toFixed(5)}, {addEventCoordinates[1].toFixed(5)}
              </p>
            ) : null}
          </div>
        ) : (
        <div className={styles.createEventForm}>
          <label className={styles.eventTypeField}>
            <span>{t("tripWorkspace.calendar.createEventTypeLabel")}</span>
            <select
              value={addEventKind}
              onChange={(e) => setAddEventKind(e.target.value as NewCalendarEventKind)}
              className={styles.eventTypeSelect}
            >
              {NEW_EVENT_KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.labelKey)}
                </option>
              ))}
            </select>
          </label>
          <Input
            label={t("tripWorkspace.calendar.createEventTitleLabel")}
            value={addEventTitle}
            onChange={(e) => setAddEventTitle(e.target.value)}
            autoFocus
          />
          <Input
            label={t("tripWorkspace.calendar.createEventTimeLabel")}
            type="time"
            value={addEventTime}
            onChange={(e) => setAddEventTime(e.target.value || "10:00")}
          />
          <Input
            label={t("tripWorkspace.calendar.createEventNotesLabel")}
            value={addEventNotes}
            onChange={(e) => setAddEventNotes(e.target.value)}
            placeholder={t("tripWorkspace.calendar.createEventNotesPlaceholder")}
          />
        </div>
        )}
      </Modal>

      {gate}
    </div>
  );
}
