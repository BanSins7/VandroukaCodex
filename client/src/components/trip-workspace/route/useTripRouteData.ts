/** The saved route of a trip, its live updates and the state the editor changes. */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParticipantTransportRealtime } from "@/hooks/useParticipantTransportRealtime";
import { useParticipantTransport, useTripLocations, useTripRoute } from "@/hooks/useTripWorkspaceSections";
import {
  buildOriginLegSegments,
  buildOriginStop,
  enrichRouteLegsWithRouting,
  type OriginLegSegment,
} from "@/lib/routeLegRouting";
import { onTripSyncMany } from "@/lib/tripSyncBus";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import type { ParticipantTransportSnapshot } from "@/types/participantTransport";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import { cleanRouteStops } from "./routeEditing";

export function useTripRouteData(tripId: string) {
  const { t, i18n } = useTranslation();
  const { user, isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const currentMembershipId = useMemo(
    () => trip?.members?.find((member) => member.id === user?.id)?.membershipId ?? null,
    [trip?.members, user?.id]
  );
  const { data: apiRoute, isLoading, hasLoaded, refetch } = useTripRoute(tripId);
  const {
    data: tripLocations,
    isLoading: locationsLoading,
    hasLoaded: locationsLoaded,
    error: locationsError,
    refetch: refetchLocations,
  } = useTripLocations(isGuest ? "" : tripId);
  const {
    data: participantTransportData,
    refetch: refetchParticipantTransport,
  } = useParticipantTransport(isGuest ? "" : tripId);
  const [participantSnapshot, setParticipantSnapshot] = useState<ParticipantTransportSnapshot | null>(null);
  useEffect(() => {
    setParticipantSnapshot(participantTransportData);
  }, [participantTransportData]);
  useParticipantTransportRealtime(isGuest ? null : tripId, refetchParticipantTransport);
  useEffect(() => {
    const onRouteUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId?: string }>).detail;
      if (detail?.tripId === tripId) {
        void refetch();
        void refetchLocations();
      }
    };
    window.addEventListener("trip-route-updated", onRouteUpdated);
    window.addEventListener("trip-calendar-updated", onRouteUpdated);
    return () => {
      window.removeEventListener("trip-route-updated", onRouteUpdated);
      window.removeEventListener("trip-calendar-updated", onRouteUpdated);
    };
  }, [refetch, refetchLocations, tripId]);

  // Targeted typed-bus subscriptions — refetch only what changed.
  useEffect(() => {
    return onTripSyncMany({
      "location:added": (event) => {
        if (event.tripId !== tripId) return;
        void refetch();
        void refetchLocations();
      },
      "location:removed": (event) => {
        if (event.tripId !== tripId) return;
        void refetch();
        void refetchLocations();
      },
    });
  }, [refetch, refetchLocations, tripId]);

  const [stops, setStops] = useState<RouteStop[]>([]);
  const [legs, setLegs] = useState<RouteLeg[]>([]);
  const [displayLegs, setDisplayLegs] = useState<RouteLeg[]>([]);
  const [originLegSegments, setOriginLegSegments] = useState<OriginLegSegment[]>([]);
  const [activeStopId, setActiveStopId] = useState<string | null>(null);
  const [stopTimes, setStopTimes] = useState<Record<string, string>>({});
  // ── Set stops/legs from persisted server data (trusted source of truth) ──
  // Server recalculates the route when locations are added/removed via
  // rebuildRouteFromLocationSelectionsInTx, so we never need to rebuild client-side.
  // Only legacy fallback for very old trips that used route.points format.
  useEffect(() => {
    if (isGuest) return;
    const apiStops = (apiRoute?.stops as RouteStop[] | undefined) ?? [];
    const apiLegs = (apiRoute?.legs as RouteLeg[] | undefined) ?? [];

    // Trust persisted server data — it's the source of truth.
    // Server recalculates the route when locations change.
    if (apiStops.length > 0) {
      setStops(cleanRouteStops(apiStops, t));
      setLegs(apiLegs);
      setActiveStopId((current) => current ?? apiStops[0]?.id ?? null);
      setStopTimes(Object.fromEntries(apiStops.map((s) => [s.id, s.time])));
      return;
    }

    // Still loading initial data — wait for API to return
    if (!hasLoaded) return;

    // Empty server route is authoritative. Do not resurrect stale wizard or
    // client-only route points after the user has removed them.
    setStops([]);
    setLegs([]);
    setActiveStopId(null);
    setStopTimes({});
  }, [apiRoute, hasLoaded, isGuest, t]);

  useEffect(() => {
    if (stops.length === 0 || legs.length === 0) {
      setDisplayLegs(legs);
      return;
    }

    let cancelled = false;
    void enrichRouteLegsWithRouting(stops, legs, i18n.language).then((enriched) => {
      if (!cancelled) setDisplayLegs(enriched);
    });

    return () => {
      cancelled = true;
    };
  }, [stops, legs, i18n.language]);

  const departure = trip?.creationState?.departureLocation;
  const originStop = useMemo(() => {
    // The trip departure point is part of the canonical route for both solo
    // and group trips. Participant transport layers may add personal origins,
    // but they must not hide the route's shared start marker.
    if (!departure?.label?.trim()) return null;
    return buildOriginStop(
      departure,
      t("tripWorkspace.route.myLocation")
    );
  }, [departure, t]);
  const firstRealStop = useMemo(
    () => stops.find((stop) => stop.type !== "free-day") ?? null,
    [stops]
  );

  useEffect(() => {
    if (!originStop || !firstRealStop) {
      setOriginLegSegments([]);
      return;
    }

    let cancelled = false;
    const transport = trip?.creationState?.transport;

    void buildOriginLegSegments(originStop, firstRealStop, i18n.language, {
      preferredTransport: transport?.preferredTransport,
    }).then((segments) => {
      if (!cancelled) setOriginLegSegments(segments);
    });

    return () => {
      cancelled = true;
    };
  }, [firstRealStop, originStop, trip?.creationState?.transport, i18n.language]);

  const apiStopsCount = (apiRoute?.stops as RouteStop[] | undefined)?.length ?? 0;
  const selectedLocationsCount = tripLocations?.selected?.length ?? 0;
  const waitingForLocationsFallback =
    hasLoaded &&
    apiStopsCount === 0 &&
    selectedLocationsCount === 0 &&
    locationsLoading &&
    !locationsLoaded &&
    !locationsError;

  return {
    tripId,
    trip,
    user,
    isGuest,
    currentMembershipId,
    /** True until the first answer about the route has arrived. */
    isFirstLoad: !isGuest && ((isLoading && !hasLoaded) || waitingForLocationsFallback),
    refetch,
    refetchLocations,
    tripLocations,
    participantPlans: participantSnapshot?.plans ?? [],
    stops,
    setStops,
    legs,
    setLegs,
    displayLegs,
    setDisplayLegs,
    stopTimes,
    setStopTimes,
    activeStopId,
    setActiveStopId,
    originStop,
    firstRealStop,
    originLegSegments,
  };
}

export type TripRouteData = ReturnType<typeof useTripRouteData>;
