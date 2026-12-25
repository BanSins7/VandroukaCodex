"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  deleteTripBooking,
  deleteTripCalendarEvent,
  removeLocationSelection,
  saveTripCalendarEvent,
  saveTripRoute,
  syncTripRouteFromCalendar,
} from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { showToast } from "@/lib/toast";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import type { CalendarEvent } from "@/types/tripCalendar";
import {
  calendarEventPayload,
  formatTimeMinutes,
  parseTimeFromLine,
  rebuildRouteLegs,
  routeStopIdFromEvent,
  sortEventsChronologically,
  withCalendarEventTime,
} from "./calendarModel";
import type { TripCalendarData } from "./useTripCalendarData";

/** The event opened from the grid: changing its time and deleting it. */
export function useSelectedCalendarEvent({
  tripId,
  isGuest,
  calendar,
}: {
  tripId: string;
  isGuest: boolean;
  calendar: TripCalendarData;
}) {
  const { t } = useTranslation();
  const { days, refetch, refetchLocations, refetchRoute, routeLegs, routeStops, selectedLocations, setDays } = calendar;
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [selectedEventTime, setSelectedEventTime] = useState("10:00");
  const [savingSelectedEvent, setSavingSelectedEvent] = useState(false);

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
              day.events.map((event) => (event.id === updatedEvent.id ? updatedEvent : event)),
            ),
          }
        : day,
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
      await saveTripCalendarEvent(tripId, calendarEventPayload(updatedEvent, updatedEvent.date, Math.max(0, position)));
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
    setDays((current) =>
      current.map((day) => {
        const events = day.events.filter((item) => item.id !== event.id);
        return {
          ...day,
          events,
          emptyState: events.length === 0 ? (day.emptyState ?? "add") : undefined,
        };
      }),
    );
    setSelectedEvent((current) => (current?.id === event.id ? null : current));

    if (isGuest) {
      showToast.success(t("tripWorkspace.calendar.eventDeleted"));
      return;
    }

    try {
      await ensureTripOnServer(tripId);
      const routeStopId = routeStopIdFromEvent(event, tripId);
      const routeStop = routeStopId ? routeStops.find((stop) => stop.id === routeStopId) : undefined;
      const catalogId = routeStop?.placeId ?? routeStop?.place_id;
      const selection = catalogId ? selectedLocations.find((item) => item.id === catalogId) : undefined;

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

  return {
    handleDeleteEvent,
    handleOpenEvent,
    handleSaveSelectedEventTime,
    savingSelectedEvent,
    selectedEvent,
    selectedEventTime,
    setSelectedEvent,
    setSelectedEventTime,
  };
}

export type SelectedCalendarEvent = ReturnType<typeof useSelectedCalendarEvent>;
