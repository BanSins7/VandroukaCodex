"use client";

import { ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { emitTripSync } from "@/lib/tripSyncBus";
import { PageTransition } from "@/components/PageTransition";
import { TripWorkspaceShell } from "@/components/trip-workspace/TripWorkspaceShell";
import { TripAlesyaAssistant } from "@/components/trip-workspace/TripAlesyaAssistant";
import { getTripSectionFromPath } from "@/lib/tripAlesyaContext";
import { ensureTripWorkspaceTripInStore } from "@/lib/ensureTripWorkspaceTrip";
import { useTripCreationState } from "@/hooks/useTripCreationState";
import { useTripItinerarySync } from "@/hooks/useTripItinerarySync";
import { useTripSync } from "@/hooks/useTripSync";
import { prefetchTripWorkspaceSections } from "@/lib/tripQueryKeys";
import { ApiError } from "@/lib/apiClient";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { usePathname, useRouter } from "next/navigation";

export function TripWorkspaceLayoutClient({
  tripId,
  children,
}: {
  tripId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isGuest, isAuthenticated, isHydrated } = useAuthStore();
  const loadTripAccess = useSubscriptionStore((state) => state.loadTripAccess);

  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  useTripCreationState(tripId);
  useTripItinerarySync(tripId);
  useTripSync(tripId);

  useLayoutEffect(() => {
    ensureTripWorkspaceTripInStore(tripId);
  }, [tripId]);

  useEffect(() => {
    ensureTripWorkspaceTripInStore(tripId);
    const unsub = useTripsStore.persist.onFinishHydration(() => {
      ensureTripWorkspaceTripInStore(tripId);
    });
    return unsub;
  }, [tripId]);

  useEffect(() => {
    if (!trip) {
      ensureTripWorkspaceTripInStore(tripId);
    }
  }, [trip, tripId]);

  useEffect(() => {
    if (!isHydrated || isGuest || !isAuthenticated) return;
    let cancelled = false;

    void loadTripAccess(tripId)
      .then((access) => {
        if (cancelled || access.isOrganizer || !access.paymentRequired) return;
        const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
        router.replace(
          withLocale(`/dashboard/profile/billing?tripId=${encodeURIComponent(tripId)}&reason=group_access`, locale)
        );
      })
      .catch((error) => {
        if (error instanceof ApiError && (error.status === 401 || error.status === 404)) return;
        console.warn("[trip workspace] billing gate failed:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [tripId, pathname, router, isHydrated, isGuest, isAuthenticated, loadTripAccess]);

  useEffect(() => {
    if (!isHydrated || isGuest || !isAuthenticated) return;
    void useTripsStore.getState().syncTrip(tripId);
  }, [tripId, isHydrated, isGuest, isAuthenticated]);

  // Emit trip:dates-changed when the date range mutates so calendar/budget refresh.
  const lastDatesRef = useRef<{ start?: string; end?: string }>({});
  useEffect(() => {
    const start = trip?.startDate;
    const end = trip?.endDate;
    const prev = lastDatesRef.current;
    if (prev.start === start && prev.end === end) return;
    const hadPrevious = prev.start !== undefined || prev.end !== undefined;
    lastDatesRef.current = { start, end };
    if (hadPrevious) {
      emitTripSync({
        type: "trip:dates-changed",
        tripId,
        startDate: start,
        endDate: end,
      });
    }
  }, [tripId, trip?.startDate, trip?.endDate]);

  useEffect(() => {
    if (!isHydrated || isGuest || !isAuthenticated) return;
    void prefetchTripWorkspaceSections(queryClient, tripId).catch((error) => {
      if (error instanceof ApiError && error.status === 401) return;
      console.warn("[trip workspace] prefetch failed:", error);
    });
  }, [tripId, isHydrated, isGuest, isAuthenticated, queryClient]);

  const section = getTripSectionFromPath(pathname, tripId);
  const showAlesyaAssistant = section !== "chat" && section !== "assistant";

  return (
    <PageTransition fullscreen>
      <TripWorkspaceShell tripId={tripId}>
        {children}
        {showAlesyaAssistant && <TripAlesyaAssistant tripId={tripId} />}
      </TripWorkspaceShell>
    </PageTransition>
  );
}
