"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/apiClient";
import { tripQueryKeys } from "@/lib/tripQueryKeys";

type FetchState<T> = {
  data: T | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  hasLoaded: boolean;
};

function useTripSection<T>(path: string | null, options?: { skipAuth?: boolean }): FetchState<T> {
  const query = useQuery({
    queryKey: path ? tripQueryKeys.api(path) : (["api", "disabled"] as const),
    queryFn: async ({ signal }) => {
      if (!path) throw new Error("Missing trip section path");
      const timeoutController = new AbortController();
      const timeoutId = window.setTimeout(() => timeoutController.abort(), 25_000);
      const onAbort = () => timeoutController.abort();
      signal.addEventListener("abort", onAbort);
      try {
        return await api.get<T>(path, {
          ...(options?.skipAuth ? { skipAuth: true } : undefined),
          signal: timeoutController.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
        signal.removeEventListener("abort", onAbort);
      }
    },
    enabled: Boolean(path),
  });

  const refetch = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error : query.error ? new Error(String(query.error)) : null,
    refetch,
    hasLoaded: query.isFetched,
  };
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

export type LocationCatalogPage = {
  items: unknown[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

const CATALOG_PAGE_SIZE = 24;

/** Keep previous catalog page visible while the next page/filter loads (avoids empty flash). */
export function useLocationCatalog(options?: {
  category?: string;
  page?: number;
  q?: string;
  limit?: number;
}) {
  const category = options?.category ?? "all";
  const page = options?.page ?? 1;
  const q = options?.q?.trim() ?? "";
  const limit = options?.limit ?? CATALOG_PAGE_SIZE;

  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  if (category && category !== "all") params.set("category", category);
  if (q) params.set("q", q);

  const path = `/locations/catalog?${params.toString()}`;

  const query = useQuery({
    queryKey: tripQueryKeys.catalog(params.toString()),
    queryFn: ({ signal }) =>
      api.get<LocationCatalogPage>(path, { skipAuth: true, signal }),
    placeholderData: (previous) => previous,
  });

  const refetch = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error : query.error ? new Error(String(query.error)) : null,
    refetch,
    hasLoaded: query.isFetched,
  };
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

export async function updateTripBudgetExpense(
  tripId: string,
  expenseId: string,
  payload: Record<string, unknown>
) {
  return api.patch(`/trips/${tripId}/budget/expenses/${expenseId}`, payload);
}

export async function deleteTripBudgetExpense(tripId: string, expenseId: string) {
  return api.delete(`/trips/${tripId}/budget/expenses/${expenseId}`);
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

export async function syncTripRouteFromCalendar(tripId: string) {
  return api.post<{ synced: boolean }>(`/trips/${tripId}/calendar/sync-route`);
}
