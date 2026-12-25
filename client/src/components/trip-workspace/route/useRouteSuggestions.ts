/** Places and events near the route: finding, adding and dismissing them. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { addLocationSelection, saveTripRoute } from "@/hooks/useTripWorkspaceSections";
import { allEvents } from "@/landing/data/eventsData";
import { useCmsEvents } from "@/landing/lib/cmsContent";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import {
  buildRouteEventSuggestions,
  buildRouteNearbySuggestions,
  type RouteCorridorSegment,
  type RouteNearbySuggestion,
} from "@/lib/routeNearbySuggestions";
import { showToast } from "@/lib/toast";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { emitTripSync } from "@/lib/tripSyncBus";
import { useTripsStore } from "@/store/tripsStore";
import type { RouteStop } from "@/types/tripRoute";
import { normalizeTripGoals, placeIdsInRoute, rebuildLegsForStops, suggestionInsertionPlacement } from "./routeEditing";
import type { TripRouteData } from "./useTripRouteData";

export function useRouteSuggestions(route: TripRouteData, routeMapStops: RouteStop[]) {
  const { t, i18n } = useTranslation();
  const {
    tripId, trip, isGuest, currentMembershipId, tripLocations, refetch, refetchLocations,
    stops, setStops, legs, setLegs, setDisplayLegs,
  } = route;
  const [routeSegments, setRouteSegments] = useState<RouteCorridorSegment[]>([]);
  const [nearbySuggestions, setNearbySuggestions] = useState<RouteNearbySuggestion[]>([]);
  const [eventSuggestions, setEventSuggestions] = useState<RouteNearbySuggestion[]>([]);
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  const [suggestionBusyId, setSuggestionBusyId] = useState<string | null>(null);

  const selectedTripGoals = useMemo(
    () => normalizeTripGoals([
      ...(trip?.creationState?.selectedTripGoals ?? []),
      trip?.creationState?.selectedTripGoal,
    ]),
    [trip?.creationState?.selectedTripGoal, trip?.creationState?.selectedTripGoals]
  );
  const customTripWish = trip?.creationState?.customTripGoal?.trim() ?? "";
  const cmsEvents = useCmsEvents(allEvents);
  const dismissedEventIds = useMemo(
    () => trip?.creationState?.routePlanning?.dismissedSuggestedEventIds ?? [],
    [trip?.creationState?.routePlanning?.dismissedSuggestedEventIds]
  );
  const dismissedSuggestionIds = useMemo(
    () => trip?.creationState?.routePlanning?.dismissedSuggestedPlaceIds ?? [],
    [trip?.creationState?.routePlanning?.dismissedSuggestedPlaceIds]
  );
  const excludedSuggestionIds = useMemo(
    () => placeIdsInRoute(routeMapStops, tripLocations?.selected ?? []),
    [routeMapStops, tripLocations?.selected]
  );
  const routeCorridorKey = useMemo(
    () => routeSegments
      .map((segment) => `${segment.legId}:${segment.points
        .map((point) => `${point[0].toFixed(5)},${point[1].toFixed(5)}`)
        .join(";")}`)
      .join("|"),
    [routeSegments]
  );

  const handleRouteGeometryChange = useCallback((segments: RouteCorridorSegment[]) => {
    setRouteSegments(segments);
  }, []);

  useEffect(() => {
    if (!routeCorridorKey || routeSegments.length === 0 || stops.length === 0) {
      setNearbySuggestions([]);
      setEventSuggestions([]);
      setActiveSuggestionId(null);
      return;
    }

    let cancelled = false;
    void buildRouteNearbySuggestions({
      routeSegments,
      goals: selectedTripGoals,
      customWish: customTripWish,
      locale: i18n.language,
      excludedIds: excludedSuggestionIds,
      dismissedIds: dismissedSuggestionIds,
      radiusKm: 10,
      limit: 5,
    })
      .then((suggestions) => {
        if (cancelled) return;
        setNearbySuggestions(suggestions);
        setActiveSuggestionId((current) =>
          current && suggestions.some((suggestion) => suggestion.id === current) ? current : null
        );
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("[route] nearby suggestion load failed", error);
        setNearbySuggestions([]);
        setActiveSuggestionId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [
    customTripWish,
    dismissedSuggestionIds,
    excludedSuggestionIds,
    i18n.language,
    routeCorridorKey,
    routeSegments,
    selectedTripGoals,
    stops.length,
  ]);

  const tripStartForEvents = trip?.startDate ?? trip?.creationState?.travelDates?.departureDate ?? trip?.creationState?.travelDates?.startDate;
  const tripEndForEvents = trip?.endDate ?? trip?.creationState?.travelDates?.returnDate ?? trip?.creationState?.travelDates?.endDate ?? tripStartForEvents;

  useEffect(() => {
    if (!routeCorridorKey || routeSegments.length === 0 || !tripStartForEvents) {
      setEventSuggestions([]);
      return;
    }
    setEventSuggestions(buildRouteEventSuggestions({
      routeSegments,
      events: cmsEvents,
      tripStartDate: tripStartForEvents,
      tripEndDate: tripEndForEvents,
      excludedIds: [...excludedSuggestionIds, ...dismissedEventIds],
      radiusKm: 10,
      limit: 12,
    }));
  }, [cmsEvents, dismissedEventIds, excludedSuggestionIds, routeCorridorKey, routeSegments, tripEndForEvents, tripStartForEvents]);

  const mapSuggestions = useMemo(
    () => [...nearbySuggestions, ...eventSuggestions]
      .sort((left, right) => left.routeProgressRatio - right.routeProgressRatio),
    [eventSuggestions, nearbySuggestions],
  );

  const handleDismissNearbySuggestion = useCallback(async (suggestion: RouteNearbySuggestion) => {
    if (suggestionBusyId) return;
    const isEvent = suggestion.kind === "event";
    const previousSuggestions = isEvent ? eventSuggestions : nearbySuggestions;
    const routePlanning = trip?.creationState?.routePlanning ?? {
      routeInitialized: true,
      selectedRouteStops: [],
      servicePlaceIds: [],
      selectedServiceStops: [],
      recommendedPlaceIds: [],
      selectedPlaceModalId: null,
      lastAlesyaQuery: "",
      dismissedSuggestedPlaceIds: [],
      dismissedSuggestedEventIds: [],
    };
    const key = isEvent ? "dismissedSuggestedEventIds" : "dismissedSuggestedPlaceIds";
    const nextDismissed = [...new Set([
      ...(routePlanning[key] ?? []),
      suggestion.id,
    ])];

    setSuggestionBusyId(suggestion.id);
    if (isEvent) setEventSuggestions((current) => current.filter((item) => item.id !== suggestion.id));
    else setNearbySuggestions((current) => current.filter((item) => item.id !== suggestion.id));
    setActiveSuggestionId(null);
    try {
      await useTripsStore.getState().patchCreationState(tripId, {
        routePlanning: {
          ...routePlanning,
          [key]: nextDismissed,
        },
      });
      showToast.info(t("tripWorkspace.route.nearbySuggestion.dismissed", { name: suggestion.name }));
    } catch {
      if (isEvent) setEventSuggestions(previousSuggestions);
      else setNearbySuggestions(previousSuggestions);
      showToast.error(t("tripWorkspace.route.nearbySuggestion.dismissError"));
    } finally {
      setSuggestionBusyId(null);
    }
  }, [eventSuggestions, nearbySuggestions, suggestionBusyId, t, trip?.creationState?.routePlanning, tripId]);

  const handleAddNearbySuggestion = useCallback(async (suggestion: RouteNearbySuggestion) => {
    if (suggestionBusyId) return;
    setSuggestionBusyId(suggestion.id);

    try {
      const placement = suggestionInsertionPlacement(stops, suggestion);
      if (suggestion.kind === "event") {
        // CMS event IDs are not catalog POI IDs. Save an explicit custom route
        // stop; the existing route API will rebuild its calendar entry atomically.
        const eventStart = suggestion.eventStartDate?.slice(0, 10);
        const eventEnd = suggestion.eventEndDate?.slice(0, 10) || eventStart;
        const tripStart = tripStartForEvents?.slice(0, 10);
        const tripEnd = tripEndForEvents?.slice(0, 10) || tripStart;
        if (!eventStart || !eventEnd || !tripStart || !tripEnd) throw new Error("EVENT_DATE_MISSING");
        const date = eventStart > tripStart ? eventStart : tripStart;
        if (date > eventEnd || date > tripEnd) throw new Error("EVENT_OUTSIDE_TRIP");
        const dayNumber = (value: string) => {
          const [y, m, d] = value.split("-").map(Number);
          return Date.UTC(y!, m! - 1, d!);
        };
        const day = Math.max(1, Math.round((dayNumber(date) - dayNumber(tripStart)) / 86400000) + 1);
        const scheduleAnchor = placement.stopIndex > 0 ? stops[placement.stopIndex - 1] : stops[0];
        const eventTime = suggestion.eventTime?.match(/\b([01]\d|2[0-3]):([0-5]\d)\b/);
        const newStop: RouteStop = {
          id: `route-event-${suggestion.id}`,
          type: "custom",
          day,
          time: eventTime ? `${eventTime[1]}:${eventTime[2]}` : scheduleAnchor?.time ?? "12:00",
          name: suggestion.name,
          description: suggestion.description,
          coordinates: suggestion.coordinates,
          image: suggestion.image,
          tags: [{ id: `route-event:${suggestion.id}`, labelKey: "tripWorkspace.calendar.types.activity" }],
          source: "user-choice",
        };
        if (excludedSuggestionIds.includes(suggestion.id)) throw new Error("EVENT_ALREADY_ADDED");
        const nextStops = [...stops.slice(0, placement.stopIndex), newStop, ...stops.slice(placement.stopIndex)];
        const nextLegs = rebuildLegsForStops(nextStops, legs);
        if (isGuest) {
          setStops(nextStops);
          setLegs(nextLegs);
          setDisplayLegs(nextLegs);
        } else {
          await ensureTripOnServer(tripId);
          await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
          dispatchItineraryUpdated(tripId);
          await refetch();
        }
      } else if (isGuest) {
        const scheduleAnchor = placement.stopIndex > 0 ? stops[placement.stopIndex - 1] : stops[0];
        const newStop: RouteStop = {
          id: suggestion.id,
          placeId: suggestion.id,
          type: "attraction",
          day: scheduleAnchor?.day ?? 1,
          time: scheduleAnchor?.time ?? "12:00",
          name: suggestion.name,
          description: suggestion.description,
          coordinates: suggestion.coordinates,
          image: suggestion.image,
          tags: [],
          source: "site-places",
        };
        const nextStops = [...stops.slice(0, placement.stopIndex), newStop, ...stops.slice(placement.stopIndex)];
        const nextLegs = rebuildLegsForStops(nextStops, legs);
        setStops(nextStops);
        setLegs(nextLegs);
        setDisplayLegs(nextLegs);
      } else {
        await ensureTripOnServer(tripId);
        await addLocationSelection(
          tripId,
          suggestion.id,
          "manual",
          currentMembershipId ? [currentMembershipId] : undefined,
          placement.selectionPosition,
        );
        emitTripSync({
          type: "location:added",
          tripId,
          place: {
            id: suggestion.id,
            name: suggestion.name,
            description: suggestion.description,
            coordinates: suggestion.coordinates,
            image: suggestion.image,
          },
        });
        dispatchItineraryUpdated(tripId);
        await Promise.all([refetch(), refetchLocations()]);
      }

      if (suggestion.kind === "event") {
        setEventSuggestions((current) => current.filter((item) => item.id !== suggestion.id));
      } else {
        setNearbySuggestions((current) => current.filter((item) => item.id !== suggestion.id));
      }
      setActiveSuggestionId(null);
      showToast.success(t("tripWorkspace.route.nearbySuggestion.added", { name: suggestion.name }));
    } catch {
      showToast.error(t("tripWorkspace.route.nearbySuggestion.addError"));
    } finally {
      setSuggestionBusyId(null);
    }
  }, [
    currentMembershipId,
    excludedSuggestionIds,
    isGuest,
    legs,
    refetch,
    refetchLocations,
    setDisplayLegs,
    setLegs,
    setStops,
    stops,
    suggestionBusyId,
    t,
    tripEndForEvents,
    tripStartForEvents,
    tripId,
  ]);

  return {
    suggestions: mapSuggestions,
    activeSuggestionId,
    setActiveSuggestionId,
    suggestionBusyId,
    addSuggestion: handleAddNearbySuggestion,
    dismissSuggestion: handleDismissNearbySuggestion,
    onRouteGeometryChange: handleRouteGeometryChange,
  };
}
