import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { retrieveRagContext } from "./retriever.js";
import { indexKnowledgeBase } from "./indexer.js";
import { retrieveRoutePlacesOnly } from "./routePlaces.js";
import { fetchTransportBetween, formatTransportContext } from "./transportContext.js";
import { searchLiveServices } from "./liveServices.js";
import { fetchTripContextSnapshot } from "./tripContext.js";
import { verifyAccess } from "../auth/jwt.js";
import { authorizeTrip } from "../trips/access.js";

export const ragRouter = Router();

function requireServiceAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.header("x-service-token");
  const expected = process.env.SERVICE_TOKEN;
  if (!expected || token !== expected) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

const contextSchema = z.object({
  query: z.string().min(1).max(4000),
  tripId: z.string().optional(),
  allowLiveTransport: z.boolean().optional(),
  forceWebSearch: z.boolean().optional(),
});

const tripContextSchema = z.object({
  tripId: z.string().min(1).max(120),
  currentLocation: z.object({
    lat: z.number().finite(),
    lng: z.number().finite(),
  }).optional(),
});

const routePlacesSchema = z.object({
  query: z.string().max(4000).default(""),
  limit: z.number().int().min(1).max(80).optional(),
  includeIds: z.array(z.string()).max(40).optional(),
  departureLat: z.number().finite().optional(),
  departureLng: z.number().finite().optional(),
});

const liveServicesSchema = z.object({
  kind: z.enum(["hotel", "restaurant", "cafe", "gas", "pharmacy", "transport", "attraction", "service"]),
  routeStops: z.array(z.string().min(1).max(160)).max(12).default([]),
  userQuery: z.string().max(500).optional(),
  limit: z.number().int().min(1).max(12).optional(),
});


/** A trusted service may request trip data only on behalf of a verified trip reader.
 * Never authorize using a client-supplied currentUserId or the service token alone. */
async function authorizedTripUser(req: Request, res: Response, tripId: string): Promise<string | null> {
  const bearer = req.header("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const user = bearer ? verifyAccess(bearer) : null;
  if (!user?.sub) {
    res.status(401).json({ error: "Authentication required", code: "AUTH_REQUIRED" });
    return null;
  }
  const access = await authorizeTrip(tripId, user.sub, "trip:read");
  if (!access.ok) {
    res.status(access.status).json({ error: access.error, code: access.code });
    return null;
  }
  return user.sub;
}

ragRouter.post("/authorize-trip", requireServiceAuth, async (req, res) => {
  const parsed = tripContextSchema.pick({ tripId: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  try {
    const userId = await authorizedTripUser(req, res, parsed.data.tripId);
    if (userId) res.json({ ok: true });
  } catch (err) {
    console.error("[rag] trip authorization failed:", err);
    res.status(503).json({ error: "Access verification unavailable" });
  }
});

ragRouter.post("/trip-context", requireServiceAuth, async (req, res) => {
  const parsed = tripContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid payload" });
  }

  try {
    const userId = await authorizedTripUser(req, res, parsed.data.tripId);
    if (!userId) return;
    const snapshot = await fetchTripContextSnapshot(parsed.data.tripId, {
      currentLocation: parsed.data.currentLocation,
      currentUserId: userId,
    });
    if (!snapshot) return res.status(404).json({ error: "Trip not found" });
    return res.json(snapshot);
  } catch (err) {
    console.error("[rag] trip-context error:", err);
    return res.status(500).json({ error: "Trip context failed" });
  }
});

ragRouter.post("/context", requireServiceAuth, async (req, res) => {
  const parsed = contextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid payload" });
  }

  try {
    const userId = parsed.data.tripId
      ? await authorizedTripUser(req, res, parsed.data.tripId)
      : null;
    if (parsed.data.tripId && !userId) return;
    const result = await retrieveRagContext(parsed.data.query, {
      tripId: parsed.data.tripId,
      allowLiveTransport: parsed.data.allowLiveTransport,
      forceWebSearch: parsed.data.forceWebSearch,
      currentUserId: userId ?? undefined,
    });
    res.json(result);
  } catch (err) {
    console.error("[rag] retrieve error:", err);
    res.status(500).json({ error: "RAG retrieval failed" });
  }
});

ragRouter.post("/route-places", requireServiceAuth, async (req, res) => {
  const parsed = routePlacesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid payload" });
  }

  try {
    const places = await retrieveRoutePlacesOnly(parsed.data.query, {
      limit: parsed.data.limit,
      includeIds: parsed.data.includeIds,
      departureLat: parsed.data.departureLat,
      departureLng: parsed.data.departureLng,
    });
    res.json({ places });
  } catch (err) {
    console.error("[rag] route places retrieve error:", err);
    res.status(500).json({ error: "Route places retrieval failed" });
  }
});

ragRouter.post("/live-services", requireServiceAuth, async (req, res) => {
  const parsed = liveServicesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid payload" });
  }

  try {
    const items = await searchLiveServices(parsed.data);
    res.json({ items });
  } catch (err) {
    console.error("[rag] live services error:", err);
    res.status(500).json({ error: "Live service lookup failed" });
  }
});

const transportSchema = z.object({
  from: z.string().min(1).max(200),
  to: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

ragRouter.post("/transport", requireServiceAuth, async (req, res) => {
  const parsed = transportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid payload" });
  }
  try {
    const leg = await fetchTransportBetween(parsed.data.from, parsed.data.to, parsed.data.date);
    if (!leg) return res.json({ leg: null });
    const context = formatTransportContext([leg]);
    res.json({ leg, context });
  } catch (err) {
    console.error("[rag] transport error:", err);
    res.status(500).json({ error: "Transport lookup failed" });
  }
});

ragRouter.post("/reindex", requireServiceAuth, async (_req, res) => {
  try {
    const stats = await indexKnowledgeBase();
    res.json({ ok: true, ...stats });
  } catch (err) {
    console.error("[rag] reindex error:", err);
    res.status(500).json({ error: "Reindex failed" });
  }
});
