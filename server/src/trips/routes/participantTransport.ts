import { Router, type Response } from "express";
import { z } from "zod";
import type { AuthedRequest } from "../../auth/middleware.js";
import { lockTrip, queryOne, runInTransaction } from "../../db.js";
import type { TripRow } from "../../db/types.js";
import { hub } from "../../ws/hub.js";
import { authorizeTrip } from "../access.js";
import {
  ParticipantTransportError,
  loadParticipantTransport,
  resolveParticipantTravelPlace,
  saveParticipantTransport,
} from "../participantTransport.js";
import { resolveTripBudgetCurrency, syncParticipantTransportCostsToBudget } from "../budgetSync.js";

export const participantTransportRouter = Router({ mergeParams: true });

const saveSchema = z.object({
  revision: z.number().int().min(0),
  originQuery: z.string().trim().min(2).max(180),
  returnQuery: z.string().trim().min(2).max(180).optional(),
  transitQueries: z.array(z.string().trim().min(2).max(180)).max(3).default([]),
  // destinationQuery is the canonical arrival city/place. destinationStopId stays
  // accepted for old clients and old saved flows during the rollout.
  destinationQuery: z.string().trim().min(2).max(180).optional(),
  destinationStopId: z.string().trim().min(1).max(200).optional(),
  outboundAt: z.string().datetime({ offset: true }),
  returnAt: z.string().datetime({ offset: true }),
  mode: z.enum(["car", "bus", "train", "flight", "transit", "walking"]),
  currency: z.string().trim().max(3).optional(),
  estimatedCost: z.number().finite().min(0).max(1_000_000).nullable().optional(),
  confirm: z.boolean().default(false),
}).refine((value) => Boolean(value.destinationQuery || value.destinationStopId), {
  message: "Arrival city is required",
  path: ["destinationQuery"],
});

function sendError(res: Response, error: unknown) {
  if (error instanceof ParticipantTransportError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  console.error("[participant-transport] operation failed", error);
  return res.status(500).json({
    error: "Participant transport operation failed",
    code: "PARTICIPANT_TRANSPORT_FAILED",
  });
}

participantTransportRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "participant-transport:read");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  try {
    return res.json(await loadParticipantTransport(tripId));
  } catch (error) {
    return sendError(res, error);
  }
});

participantTransportRouter.get("/geocode", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "participant-transport:read");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const parsed = z.string().trim().min(2).max(180).safeParse(req.query.q);
  if (!parsed.success) return res.status(400).json({ error: "Invalid place query", code: "INVALID_TRAVEL_PLACE" });
  try {
    return res.json({ place: await resolveParticipantTravelPlace(parsed.data) });
  } catch (error) {
    return sendError(res, error);
  }
});

participantTransportRouter.put("/:membershipId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "participant-transport:write");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const parsed = saveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid participant travel plan",
      code: "INVALID_PARTICIPANT_TRAVEL_PLAN",
      issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
  }
  try {
    const plan = await saveParticipantTransport({
      tripId,
      membershipId: req.params.membershipId!,
      actorUserId: req.user!.sub,
      actorRole: access.access.role,
      plan: parsed.data,
    });
    hub.broadcast(tripId, {
      type: "participant_transport_updated",
      tripId,
      membershipId: plan.membershipId,
      revision: plan.revision,
    });

    // Manual participant transport cost belongs to that participant's individual
    // estimate. Keep the budget projection in sync immediately instead of waiting
    // until somebody opens the budget section (which still self-heals as fallback).
    try {
      const trip = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [tripId]);
      if (trip) {
        await runInTransaction(async (client) => {
          await lockTrip(client, tripId);
          await syncParticipantTransportCostsToBudget(tripId, resolveTripBudgetCurrency(trip));
        });
        hub.broadcast(tripId, { type: "budget_updated", tripId });
      }
    } catch (syncError) {
      console.warn("[participant-transport] budget sync deferred", syncError);
    }

    return res.json({ plan, snapshot: await loadParticipantTransport(tripId) });
  } catch (error) {
    return sendError(res, error);
  }
});
