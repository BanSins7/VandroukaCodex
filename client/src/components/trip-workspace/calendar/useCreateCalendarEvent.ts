"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  deleteTripCalendarEvent,
  saveTripCalendarEvent,
  saveTripRoute,
  syncTripRouteFromCalendar,
} from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { showToast } from "@/lib/toast";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import {
  buildManualEvent,
  calendarEventPayload,
  rebuildRouteLegs,
  routeStopFromManualEvent,
  routeStopSortValue,
  sortEventsChronologically,
  suggestDefaultTime,
  type NewCalendarEventKind,
} from "./calendarModel";
import type { TripCalendarData } from "./useTripCalendarData";

/** The form for a new calendar event: its fields, the map step and saving. */
export function useCreateCalendarEvent({
  tripId,
  isGuest,
  ensureAuth,
  calendar,
}: {
  tripId: string;
  isGuest: boolean;
  ensureAuth: (action: () => void) => void;
  calendar: TripCalendarData;
}) {
  const { t } = useTranslation();
  const { baseWeekStart, days, refetch, refetchRoute, routeLegs, routeStops, setDays, setSelectedDate } = calendar;
  const [addEventOpen, setAddEventOpen] = useState(false);
  const [addEventDate, setAddEventDate] = useState<string | null>(null);
  const [addEventTitle, setAddEventTitle] = useState("");
  const [addEventKind, setAddEventKind] = useState<NewCalendarEventKind>("activity");
  const [addEventTime, setAddEventTime] = useState("10:00");
  const [addEventNotes, setAddEventNotes] = useState("");
  const [addEventMapStep, setAddEventMapStep] = useState(false);
  const [addEventCoordinates, setAddEventCoordinates] = useState<[number, number] | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);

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
          : day,
      ),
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
        t,
      );
      if (routeStop) {
        const nextStops = [...routeStops, routeStop].sort((a, b) => routeStopSortValue(a) - routeStopSortValue(b));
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

  return {
    addEventCoordinates,
    addEventDate,
    addEventKind,
    addEventMapStep,
    addEventNotes,
    addEventOpen,
    addEventTime,
    addEventTitle,
    handleAdd,
    handleCloseAddEvent,
    handleSaveNewEvent,
    savingEvent,
    setAddEventCoordinates,
    setAddEventKind,
    setAddEventMapStep,
    setAddEventNotes,
    setAddEventTime,
    setAddEventTitle,
  };
}

export type CreateCalendarEventForm = ReturnType<typeof useCreateCalendarEvent>;
