"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/apiClient";
import { citiesMatchingTranslation } from "@/lib/catalogLocalization";
import { tripQueryKeys } from "@/lib/tripQueryKeys";
import type {
  ParticipantTransportSnapshot,
  SaveParticipantTravelPlanPayload,
  VerifiedTravelPlace,
} from "@/types/participantTransport";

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

export function useParticipantTransport(tripId: string) {
  return useTripSection<ParticipantTransportSnapshot>(
    tripId ? `/trips/${tripId}/participant-transport` : null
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

export function useTripLocations(tripId: string) {
  return useTripSection<{ selected: TripLocationSelection[]; catalog_version?: string }>(
    tripId ? `/trips/${tripId}/locations` : null
  );
}

export type TripLocationSelection = {
  selectionId: string;
  id: string;
  name: string;
  description: string;
  coordinates: [number, number];
  estimatedTime?: string;
  addedBy: string | null;
  addedByKind: "user" | "system" | "unknown";
  addedByName?: string;
  addedAt: string;
  updatedBy?: string | null;
  updatedByName?: string;
  updatedAt: string;
  source: "manual" | "onboarding" | "alesya" | "import";
  status: "planned" | "confirmed" | "completed" | "cancelled";
  day?: number;
  startTime?: string;
  assignedMembershipIds: string[];
  revision: number;
  position: number;
};

export type LocationCatalogPage = {
  items: unknown[];
  cities: string[];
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
  locale?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  limit?: number;
}) {
  const category = options?.category ?? "all";
  const page = options?.page ?? 1;
  const q = options?.q?.trim() ?? "";
  const city = options?.city?.trim() ?? "";
  const minPrice = options?.minPrice;
  const maxPrice = options?.maxPrice;
  const limit = options?.limit ?? CATALOG_PAGE_SIZE;

  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  params.set("withPhoto", "1");
  if (category === "lodging") {
    params.set("theme", "lodging");
  } else if (category === "sightseeing") {
    params.set("theme", "sightseeing");
  } else if (category === "unesco") {
    params.set(
      "theme",
      "unesco-world-heritage,unesco-tentative,unesco-intangible",
    );
  } else if (category && category !== "all") {
    params.set("category", category);
  }
  if (q) {
    params.set("q", q);
    const cities = citiesMatchingTranslation(q, options?.locale || "ru");
    if (cities.length) params.set("matchedCities", cities.join(","));
  }
  if (city) params.set("city", city);
  if (typeof minPrice === "number" && Number.isFinite(minPrice) && minPrice >= 0) params.set("minPrice", String(minPrice));
  if (typeof maxPrice === "number" && Number.isFinite(maxPrice) && maxPrice >= 0) params.set("maxPrice", String(maxPrice));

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

export async function verifyParticipantTravelPlace(tripId: string, query: string) {
  return api.get<{ place: VerifiedTravelPlace }>(
    `/trips/${tripId}/participant-transport/geocode?q=${encodeURIComponent(query)}`
  );
}

export async function saveParticipantTravelPlan(
  tripId: string,
  membershipId: string,
  payload: SaveParticipantTravelPlanPayload
) {
  return api.put<{ snapshot: ParticipantTransportSnapshot }>(
    `/trips/${tripId}/participant-transport/${encodeURIComponent(membershipId)}`,
    payload
  );
}

export async function saveTripPersonalBudget(tripId: string, payload: Record<string, unknown>) {
  return api.patch(`/trips/${tripId}/budget/personal`, payload);
}

export async function saveTripBudget(tripId: string, payload: Record<string, unknown>) {
  return api.patch(`/trips/${tripId}/budget`, payload);
}

export async function createTripBudgetExpense(tripId: string, payload: Record<string, unknown>) {
  return api.post(`/trips/${tripId}/budget/expenses`, payload);
}

export async function deleteTripBudgetExpense(tripId: string, expenseId: string, revision: number) {
  return api.delete(`/trips/${tripId}/budget/expenses/${expenseId}?revision=${revision}`);
}

export async function updateTripBudgetExpense(
  tripId: string,
  expenseId: string,
  payload: Record<string, unknown>
) {
  return api.patch(`/trips/${tripId}/budget/expenses/${expenseId}`, payload);
}

export async function saveLocationSelections(
  tripId: string,
  locationIds: string[],
  source: "manual" | "onboarding" | "alesya" | "import" = "manual"
) {
  return api.put(`/trips/${tripId}/locations/selections`, { location_ids: locationIds, source });
}

export async function addLocationSelection(
  tripId: string,
  catalogLocationId: string,
  source: "manual" | "onboarding" | "alesya" | "import" = "manual",
  assignedMembershipIds?: string[],
  position?: number,
) {
  return api.post(`/trips/${tripId}/locations/selections`, {
    catalog_location_id: catalogLocationId,
    source,
    ...(assignedMembershipIds ? { assigned_membership_ids: assignedMembershipIds } : {}),
    ...(Number.isInteger(position) ? { position } : {}),
  });
}

export async function updateLocationSelection(
  tripId: string,
  selectionId: string,
  payload: {
    revision: number;
    status?: TripLocationSelection["status"];
    day?: number | null;
    startTime?: string | null;
    assignedMembershipIds?: string[];
  }
) {
  return api.patch(`/trips/${tripId}/locations/selections/${encodeURIComponent(selectionId)}`, {
    revision: payload.revision,
    ...(payload.status !== undefined ? { status: payload.status } : {}),
    ...(payload.day !== undefined ? { day: payload.day } : {}),
    ...(payload.startTime !== undefined ? { start_time: payload.startTime } : {}),
    ...(payload.assignedMembershipIds !== undefined
      ? { assigned_membership_ids: payload.assignedMembershipIds }
      : {}),
  });
}

export async function removeLocationSelection(
  tripId: string,
  selectionId: string,
  revision: number
) {
  return api.delete(
    `/trips/${tripId}/locations/selections/${encodeURIComponent(selectionId)}?revision=${revision}`
  );
}

export async function createTripBooking(tripId: string, payload: Record<string, unknown>) {
  return api.post(`/trips/${tripId}/bookings`, payload);
}

export async function updateTripBooking(tripId: string, bookingId: string, payload: Record<string, unknown>) {
  return api.patch(`/trips/${tripId}/bookings/${bookingId}`, payload);
}

export async function deleteTripBooking(tripId: string, bookingId: string) {
  return api.delete(`/trips/${tripId}/bookings/${bookingId}`);
}

export async function saveTripCalendarEvent(tripId: string, payload: Record<string, unknown>) {
  return api.put(`/trips/${tripId}/calendar/events`, payload);
}

export async function saveTripCalendarEvents(tripId: string, events: Record<string, unknown>[]) {
  return api.put(`/trips/${tripId}/calendar/events/batch`, { events });
}

export async function syncTripRouteFromCalendar(tripId: string) {
  return api.post<{ synced: boolean }>(`/trips/${tripId}/calendar/sync-route`);
}

export async function deleteTripCalendarEvent(tripId: string, eventId: string) {
  return api.delete(`/trips/${tripId}/calendar/events/${eventId}`);
}
