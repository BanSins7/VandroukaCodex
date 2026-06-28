import { Router } from "express";
import { z } from "zod";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { hub } from "../../ws/hub.js";
import {
  ensureTripCreationState,
  mergeCreationState,
  saveTripCreationState,
  tripCreationStateSchema,
} from "../creationState.js";

export const creationRouter = Router({ mergeParams: true });

creationRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const state = await ensureTripCreationState(tripId);
  res.json(state);
});

const replaceSchema = tripCreationStateSchema;

creationRouter.put("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = replaceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const saved = await saveTripCreationState(tripId, parsed.data);
  await touchTrip(tripId);
  hub.broadcast(
    tripId,
    {
      type: "creation_state_updated",
      creationState: saved,
      updatedBy: req.user!.sub,
    },
    { exceptUser: req.user!.sub }
  );
  res.json(saved);
});

creationRouter.patch("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const patch = z.record(z.unknown()).safeParse(req.body);
  if (!patch.success) return res.status(400).json({ error: "Invalid payload" });

  const current = await ensureTripCreationState(tripId);
  const merged = mergeCreationState(current, patch.data);
  const saved = await saveTripCreationState(tripId, merged);
  await touchTrip(tripId);
  hub.broadcast(
    tripId,
    {
      type: "creation_state_updated",
      creationState: saved,
      updatedBy: req.user!.sub,
    },
    { exceptUser: req.user!.sub }
  );
  res.json(saved);
});
