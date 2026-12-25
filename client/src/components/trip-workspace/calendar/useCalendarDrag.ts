"use client";

import {
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { saveTripCalendarEvents, syncTripRouteFromCalendar } from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { showToast } from "@/lib/toast";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import type { CalendarDay } from "@/types/tripCalendar";
import {
  applyDragEnd,
  calendarEventPayload,
  findEventDay,
  isMovableCalendarEvent,
  moveEventBetweenDays,
} from "./calendarModel";
import type { TripCalendarData } from "./useTripCalendarData";

/** Prefer the column under the cursor — closestCorners misses empty days beside tall cards. */
export const calendarCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  return rectIntersection(args);
};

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

/** Moving event cards inside a day and between days. */
export function useCalendarDrag({
  tripId,
  isGuest,
  calendar,
}: {
  tripId: string;
  isGuest: boolean;
  calendar: TripCalendarData;
}) {
  const { t } = useTranslation();
  const { days, refetch, refetchLocations, refetchRoute, setDays } = calendar;
  const [activeId, setActiveId] = useState<string | null>(null);
  const dragSnapshotRef = useRef<{ eventId: string; date: string; position: number } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );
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
      finalDate && finalPosition >= 0 && (snapshot.date !== finalDate || snapshot.position !== finalPosition),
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

  const activeEvent = activeId ? (days.flatMap((d) => d.events).find((e) => e.id === activeId) ?? null) : null;

  return { activeEvent, activeId, handleDragEnd, handleDragOver, handleDragStart, sensors };
}
