import type { QueryClient } from "@tanstack/react-query";

export const tripQueryKeys = {
  api: (path: string) => ["api", path] as const,
  trip: (tripId: string) => ["trip", tripId] as const,
  route: (tripId: string) => ["api", `/trips/${tripId}/route`] as const,
  budget: (tripId: string) => ["api", `/trips/${tripId}/budget`] as const,
  calendar: (tripId: string, from?: string, to?: string) => {
    const qs = from && to ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : "";
    return ["api", `/trips/${tripId}/calendar${qs}`] as const;
  },
  bookings: (tripId: string) => ["api", `/trips/${tripId}/bookings`] as const,
  notes: (tripId: string) => ["api", `/trips/${tripId}/notes`] as const,
  locations: (tripId: string) => ["api", `/trips/${tripId}/locations`] as const,
  catalog: (params: string) => ["api", `/locations/catalog?${params}`] as const,
  workspace: (tripId: string, sections: string) =>
    ["api", `/trips/${tripId}/workspace?sections=${sections}`] as const,
};

type WorkspacePrefetchResponse = {
  route?: { stops: unknown[]; legs: unknown[] };
  budget?: Record<string, unknown>;
  bookings?: { saved: unknown[]; offers: unknown[] };
  notes?: unknown[];
  locations?: { selected: unknown[]; catalog_version?: string };
  _errors?: Record<string, string>;
};

const DEFAULT_WORKSPACE_SECTIONS = "route,budget,bookings,notes,locations";

export async function prefetchTripWorkspaceSections(queryClient: QueryClient, tripId: string) {
  const { api } = await import("@/lib/apiClient");
  const sections = DEFAULT_WORKSPACE_SECTIONS;
  const data = await api.get<WorkspacePrefetchResponse>(
    `/trips/${tripId}/workspace?sections=${sections}`
  );

  if (data.route !== undefined) {
    queryClient.setQueryData(tripQueryKeys.route(tripId), data.route);
  }
  if (data.budget !== undefined) {
    queryClient.setQueryData(tripQueryKeys.budget(tripId), data.budget);
  }
  if (data.bookings !== undefined) {
    queryClient.setQueryData(tripQueryKeys.bookings(tripId), data.bookings);
  }
  if (data.notes !== undefined) {
    queryClient.setQueryData(tripQueryKeys.notes(tripId), data.notes);
  }
  if (data.locations !== undefined) {
    queryClient.setQueryData(tripQueryKeys.locations(tripId), data.locations);
  }

  queryClient.setQueryData(tripQueryKeys.workspace(tripId, sections), data);
}
