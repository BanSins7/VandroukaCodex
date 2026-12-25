"use client";

import { addWeeks, format } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { useTripCalendar, useTripLocations, useTripRoute } from "@/hooks/useTripWorkspaceSections";
import { toDateInputValue } from "@/lib/dateUtils";
import { resolveTripEndDate, resolveTripStartDate } from "@/lib/tripTravelDates";
import { useTripsStore } from "@/store/tripsStore";
import type { CalendarDay } from "@/types/tripCalendar";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import {
  buildCalendarDaysFromLocalRoute,
  buildEmptyWeek,
  clampCalendarDays,
  mapApiDay,
  resolveTripWeekStart,
} from "./calendarModel";

/** Loads the week on screen and keeps an editable copy of its days. */
export function useTripCalendarData(tripId: string, isGuest: boolean, weekOffset: number) {
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  const baseWeekStart = resolveTripWeekStart(trip);
  const configuredTripEndDate = resolveTripEndDate(trip) || undefined;
  const { data: apiRoute, refetch: refetchRoute } = useTripRoute(isGuest ? "" : tripId);
  const { data: apiLocations, refetch: refetchLocations } = useTripLocations(isGuest ? "" : tripId);
  const routeStops = useMemo(() => (apiRoute?.stops ?? []) as RouteStop[], [apiRoute]);
  const routeLegs = useMemo(() => (apiRoute?.legs ?? []) as RouteLeg[], [apiRoute]);
  const routeEndDate = useMemo(() => {
    const dateKey = toDateInputValue(baseWeekStart);
    if (!dateKey || routeStops.length === 0) return undefined;
    const maxDay = routeStops.reduce((max, stop) => Math.max(max, Math.max(1, stop.day || 1)), 1);
    const [year, month, day] = dateKey.split("-").map(Number);
    return format(new Date(year, month - 1, day + maxDay - 1), "yyyy-MM-dd");
  }, [baseWeekStart, routeStops]);
  const tripEndDate =
    configuredTripEndDate && routeEndDate
      ? configuredTripEndDate > routeEndDate
        ? configuredTripEndDate
        : routeEndDate
      : (configuredTripEndDate ?? routeEndDate);
  const weekStart = useMemo(() => {
    const dateKey = toDateInputValue(baseWeekStart);
    if (!dateKey) return new Date();
    const [year, month, day] = dateKey.split("-").map(Number);
    return addWeeks(new Date(year, month - 1, day), weekOffset);
  }, [baseWeekStart, weekOffset]);
  const weekEnd = useMemo(
    () => format(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6), "yyyy-MM-dd"),
    [weekStart],
  );
  const queryWeekEnd = tripEndDate && tripEndDate < weekEnd ? tripEndDate : weekEnd;
  const {
    data: apiCalendar,
    isLoading,
    hasLoaded,
    refetch,
  } = useTripCalendar(tripId, format(weekStart, "yyyy-MM-dd"), queryWeekEnd);
  const routePickerCoordinates = useMemo(
    () =>
      routeStops
        .filter((stop) => stop.type !== "free-day")
        .map((stop) => stop.coordinates)
        .filter(
          (point): point is [number, number] =>
            Array.isArray(point) &&
            Number.isFinite(point[0]) &&
            Number.isFinite(point[1]) &&
            point[0] !== 0 &&
            point[1] !== 0,
        ),
    [routeStops],
  );
  const selectedLocations = useMemo(
    () =>
      (apiLocations?.selected ?? []) as Array<{
        selectionId: string;
        id: string;
        revision: number;
      }>,
    [apiLocations],
  );
  const [days, setDays] = useState<CalendarDay[]>(() =>
    clampCalendarDays(buildEmptyWeek(baseWeekStart, 0), baseWeekStart, tripEndDate),
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const routeEnhancementOptions = useMemo(() => {
    const creation = trip?.creationState;
    const creationTravelers = 1 + (creation?.selectedFriends?.length ?? 0) + (creation?.emailInvites?.length ?? 0);
    const memberTravelers = trip?.members?.length ?? 0;
    return {
      travelerCount: Math.max(1, creationTravelers, memberTravelers),
      budgetAmount: creation?.budgetAmount ?? trip?.totalBudget ?? 0,
      budgetCurrency: creation?.budgetCurrency ?? trip?.currency ?? "BYN",
      budgetAllocation: creation?.budgetAllocation,
      preferredTransport: creation?.transport?.preferredTransport,
      startDate: resolveTripStartDate(trip) || creation?.travelDates?.startDate || undefined,
      endDate: resolveTripEndDate(trip) || creation?.travelDates?.endDate || undefined,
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
          tripEndDate,
        ),
      );
      setSelectedDate(null);
      return;
    }
    const byDate = new Map(apiDays.map((day) => [day.date, day]));
    setDays(
      clampCalendarDays(
        buildEmptyWeek(baseWeekStart, weekOffset).map((day) => byDate.get(day.date) ?? day),
        baseWeekStart,
        tripEndDate,
      ),
    );
    setSelectedDate(null);
  }, [apiCalendar, baseWeekStart, isGuest, routeEnhancementOptions, trip, tripEndDate, weekOffset]);

  return {
    baseWeekStart,
    days,
    hasLoaded,
    isLoading,
    refetch,
    refetchLocations,
    refetchRoute,
    routeLegs,
    routePickerCoordinates,
    routeStops,
    selectedDate,
    selectedLocations,
    setDays,
    setSelectedDate,
    tripEndDate,
    weekEnd,
    weekStart,
  };
}

export type TripCalendarData = ReturnType<typeof useTripCalendarData>;
