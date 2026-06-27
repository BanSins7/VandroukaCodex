"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/apiClient";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import type { TripCreationState } from "@/types/tripCreationState";
import { DEFAULT_TRIP_CREATION_STATE } from "@/types/tripCreationState";

export function useTripCreationState(tripId: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isGuest = useAuthStore((s) => s.isGuest);
  const isHydrated = useAuthStore((s) => s.isHydrated);

  const creationState = useTripsStore(
    (s) => s.trips.find((t) => t.id === tripId)?.creationState ?? null
  );
  const setCreationState = useTripsStore((s) => s.setCreationState);
  const patchCreationState = useTripsStore((s) => s.patchCreationState);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchCreationState = useCallback(async () => {
    if (!tripId || isGuest || !isAuthenticated) return;
    setIsLoading(true);
    setError(null);
    try {
      const state = await api.get<TripCreationState>(`/trips/${tripId}/creation`);
      setCreationState(tripId, state);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsLoading(false);
    }
  }, [tripId, isGuest, isAuthenticated, setCreationState]);

  useEffect(() => {
    if (!isHydrated || isGuest || !isAuthenticated) return;
    if (creationState) return;
    void fetchCreationState();
  }, [isHydrated, isGuest, isAuthenticated, creationState, fetchCreationState]);

  const patch = useCallback(
    async (partial: Partial<TripCreationState>) => {
      if (isGuest || !isAuthenticated) {
        const current = creationState ?? DEFAULT_TRIP_CREATION_STATE;
        const next = { ...current, ...partial };
        setCreationState(tripId, next);
        return next;
      }
      return patchCreationState(tripId, partial);
    },
    [tripId, isGuest, isAuthenticated, creationState, setCreationState, patchCreationState]
  );

  const replace = useCallback(
    async (next: TripCreationState) => {
      if (isGuest || !isAuthenticated) {
        setCreationState(tripId, next);
        return next;
      }
      const saved = await api.put<TripCreationState>(`/trips/${tripId}/creation`, next);
      setCreationState(tripId, saved);
      return saved;
    },
    [tripId, isGuest, isAuthenticated, setCreationState]
  );

  return {
    creationState: creationState ?? DEFAULT_TRIP_CREATION_STATE,
    isLoading,
    error,
    refetch: fetchCreationState,
    patch,
    replace,
  };
}
