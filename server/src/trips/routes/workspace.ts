import { Router } from "express";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import {
  loadBookingsSection,
  loadBudgetSection,
  loadLocationsSection,
  loadNotesSection,
  loadRouteSection,
  parseWorkspaceSections,
  type WorkspaceSection,
} from "../sectionLoaders.js";

export const workspaceRouter = Router({ mergeParams: true });

const sectionLoaders: Record<
  WorkspaceSection,
  (tripId: string, userId: string, trip: NonNullable<Awaited<ReturnType<typeof assertTripMember>>>["trip"]) => Promise<unknown>
> = {
  route: (tripId) => loadRouteSection(tripId),
  budget: (tripId, userId, trip) => loadBudgetSection(tripId, userId, trip),
  bookings: (tripId) => loadBookingsSection(tripId),
  notes: (tripId) => loadNotesSection(tripId),
  locations: (tripId) => loadLocationsSection(tripId),
};

workspaceRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const userId = req.user!.sub;
  const access = await assertTripMember(tripId, userId);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const sections = parseWorkspaceSections(
    typeof req.query.sections === "string" ? req.query.sections : undefined
  );

  const results = await Promise.allSettled(
    sections.map(async (section) => {
      const data = await sectionLoaders[section](tripId, userId, access.trip);
      return [section, data] as const;
    })
  );

  const payload: Record<string, unknown> = {};
  const errors: Record<string, string> = {};

  results.forEach((result, index) => {
    const section = sections[index]!;
    if (result.status === "fulfilled") {
      payload[result.value[0]] = result.value[1];
      return;
    }
    const message =
      result.reason instanceof Error ? result.reason.message : String(result.reason);
    errors[section] = message;
    console.error(`[workspace] section ${section} failed for trip ${tripId}:`, result.reason);
  });

  if (Object.keys(payload).length === 0) {
    return res.status(500).json({ error: "Failed to load workspace", details: errors });
  }

  if (Object.keys(errors).length > 0) {
    payload._errors = errors;
  }

  res.json(payload);
});
