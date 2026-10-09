import { Router } from "express";
import type { AuthedRequest } from "../../auth/middleware.js";
import { authorizeTrip, type TripAccess } from "../access.js";
import {
  loadBudgetSection,
  loadLocationsSection,
  loadRouteSection,
  parseWorkspaceSections,
  type WorkspaceSection,
} from "../sectionLoaders.js";

export const workspaceRouter = Router({ mergeParams: true });

const sectionLoaders: Record<
  WorkspaceSection,
  (tripId: string, userId: string, trip: TripAccess["trip"]) => Promise<unknown>
> = {
  route: (tripId) => loadRouteSection(tripId),
  budget: (tripId, userId, trip) => loadBudgetSection(tripId, userId, trip),
  locations: (tripId) => loadLocationsSection(tripId),
};

workspaceRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const userId = req.user!.sub;
  const authorization = await authorizeTrip(tripId, userId, "trip:read");
  if (!authorization.ok) return res.status(authorization.status).json({ error: authorization.error, code: authorization.code });
  const access = authorization.access;

  const requestedSections = parseWorkspaceSections(
    typeof req.query.sections === "string" ? req.query.sections : undefined
  );
  const sections = access.role === "curator"
    ? requestedSections.filter((section) => section === "route" || section === "budget")
    : requestedSections;
  if (sections.length === 0) {
    return res.status(403).json({ error: "Curator section is not available", code: "CURATOR_SCOPE_FORBIDDEN" });
  }

  res.setHeader("Cache-Control", "private, no-store");
  const results = await Promise.allSettled(
    sections.map(async (section) => {
      const raw = await sectionLoaders[section](tripId, userId, access.trip);
      const data = access.role === "curator" && section === "budget" && raw && typeof raw === "object"
        ? (() => {
            const budget = raw as Record<string, unknown>;
            return {
              currency: budget.currency,
              total_budget: budget.total_budget,
              total_spent: budget.total_spent,
              traveler_count: budget.traveler_count,
              warnings: budget.warnings,
              categories: budget.categories,
              read_only: true,
            };
          })()
        : raw;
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
    // SQL, connection strings, and internal stack details stay in server logs.
    errors[section] = "Section temporarily unavailable";
    console.error(`[workspace] section ${section} failed for trip ${tripId}:`, result.reason);
  });

  if (Object.keys(payload).length === 0) {
    return res.status(500).json({ error: "Failed to load workspace", code: "WORKSPACE_UNAVAILABLE", details: errors });
  }

  if (Object.keys(errors).length > 0) {
    payload._errors = errors;
  }

  res.json(payload);
});
