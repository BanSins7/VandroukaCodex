"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/apiClient";

type FetchState<T> = {
  data: T | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
  hasLoaded: boolean;
};

function useTripSection<T>(path: string | null): FetchState<T> {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(!!path);
  const [error, setError] = useState<Error | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [tick, setTick] = useState(0);

  const refetch = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!path) {
      setData(null);
      setIsLoading(false);
      setHasLoaded(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .get<T>(path)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setHasLoaded(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setHasLoaded(true);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  return { data, isLoading, error, refetch, hasLoaded };
}

export function useTripRoute(tripId: string) {
  return useTripSection<{ stops: unknown[]; legs: unknown[] }>(
    tripId ? `/trips/${tripId}/route` : null
  );
}

export function useTripBudget(tripId: string) {
  return useTripSection<Record<string, unknown>>(tripId ? `/trips/${tripId}/budget` : null);
}

export function useTripCalendar(tripId: string, from?: string, to?: string) {
  const qs = from && to ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : "";
  return useTripSection<{ days: unknown[] }>(tripId ? `/trips/${tripId}/calendar${qs}` : null);
}

export function useTripBookings(tripId: string) {
  return useTripSection<{ saved: unknown[]; offers: unknown[] }>(
    tripId ? `/trips/${tripId}/bookings` : null
  );
}

export function useTripNotes(tripId: string) {
  return useTripSection<unknown[]>(tripId ? `/trips/${tripId}/notes` : null);
}

export function useTripLocations(tripId: string) {
  return useTripSection<{ selected: unknown[]; catalog_version?: string }>(
    tripId ? `/trips/${tripId}/locations` : null
  );
}

export function useLocationCatalog(category?: string) {
  const qs = category && category !== "all" ? `?category=${encodeURIComponent(category)}` : "";
  return useTripSection<unknown[]>(`/locations/catalog${qs}`);
}

export async function saveTripRoute(
  tripId: string,
  payload: { stops: unknown[]; legs: unknown[] }
) {
  return api.put(`/trips/${tripId}/route`, payload);
}

export async function saveTripBudget(tripId: string, payload: Record<string, unknown>) {
  return api.patch(`/trips/${tripId}/budget`, payload);
}

export async function createTripBudgetExpense(tripId: string, payload: Record<string, unknown>) {
  return api.post(`/trips/${tripId}/budget/expenses`, payload);
}

export async function saveTripNote(tripId: string, noteId: string, payload: Record<string, unknown>) {
  return api.patch(`/trips/${tripId}/notes/${noteId}`, payload);
}

export async function createTripNote(tripId: string, title: string) {
  return api.post(`/trips/${tripId}/notes`, { title });
}

export async function deleteTripNote(tripId: string, noteId: string) {
  return api.delete(`/trips/${tripId}/notes/${noteId}`);
}

export async function saveLocationSelections(tripId: string, locationIds: string[]) {
  return api.put(`/trips/${tripId}/locations/selections`, { location_ids: locationIds });
}

export async function createTripBooking(tripId: string, payload: Record<string, unknown>) {
  return api.post(`/trips/${tripId}/bookings`, payload);
}

export async function updateTripBooking(tripId: string, bookingId: string, payload: Record<string, unknown>) {
  return api.patch(`/trips/${tripId}/bookings/${bookingId}`, payload);
}

export async function saveTripCalendarEvent(tripId: string, payload: Record<string, unknown>) {
  return api.put(`/trips/${tripId}/calendar/events`, payload);
}
