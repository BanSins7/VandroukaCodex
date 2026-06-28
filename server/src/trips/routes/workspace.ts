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

  const entries = await Promise.all(
    sections.map(async (section) => {
      const data = await sectionLoaders[section](tripId, userId, access.trip);
      return [section, data] as const;
    })
  );

  res.json(Object.fromEntries(entries));
});
