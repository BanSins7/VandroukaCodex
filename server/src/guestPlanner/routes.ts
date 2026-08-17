import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import {
  GUEST_PLANNER_DRAFT_TTL_MS,
  guestPlannerDestinations,
  guestPlannerInputSchema,
  guestPlannerInterests,
  guestPlannerLocales,
  signGuestPlannerDraft,
  verifyGuestPlannerDraft,
} from "./contracts.js";
import {
  buildGuestRoutePreview,
  importGuestPlannerTrip,
  listGuestPlannerCatalog,
  loadGuestPlannerPlaces,
  resolveGuestDeparture,
} from "./service.js";

export const guestPlannerRouter = Router();

function limiter(max: number) {
  return rateLimit({
    windowMs: 60_000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: "GUEST_PLANNER_RATE_LIMIT" }),
  });
}

const catalogLimit = limiter(60);
const previewLimit = limiter(20);
const importLimit = limiter(10);

const catalogQuerySchema = z.object({
  destination: z.enum(guestPlannerDestinations).default("belarus"),
  categories: z.string().trim().max(80).optional().default(""),
  q: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(120).optional().default(""),
  freeOnly: z.enum(["0", "1"]).optional().default("0"),
  page: z.coerce.number().int().min(1).max(20).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
  locale: z.enum(guestPlannerLocales).default("ru"),
});

function plannerError(error: unknown): { status: number; code: string } {
  const code = error instanceof Error ? error.message : "GUEST_PLANNER_FAILED";
  if (code === "GUEST_PLANNER_IMPORT_CONFLICT") return { status: 409, code };
  if (code === "GUEST_PLANNER_POI_NOT_FOUND") return { status: 404, code };
  if (code.startsWith("GUEST_PLANNER_")) return { status: 400, code };
  return { status: 500, code: "GUEST_PLANNER_FAILED" };
}

guestPlannerRouter.get("/catalog", catalogLimit, async (req, res) => {
  const parsed = catalogQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "GUEST_PLANNER_INVALID_QUERY" });
  const categories = parsed.data.categories
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is (typeof guestPlannerInterests)[number] => guestPlannerInterests.includes(value as (typeof guestPlannerInterests)[number]));
  const requestedCategories = parsed.data.categories.split(",").map((value) => value.trim()).filter(Boolean);
  if (categories.length !== requestedCategories.length || new Set(categories).size !== categories.length) {
    return res.status(400).json({ error: "GUEST_PLANNER_INVALID_QUERY" });
  }
  try {
    const result = await listGuestPlannerCatalog({
      destination: parsed.data.destination,
      categories,
      q: parsed.data.q,
      city: parsed.data.city,
      freeOnly: parsed.data.freeOnly === "1",
      page: parsed.data.page,
      limit: parsed.data.limit,
      locale: parsed.data.locale,
    });
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
    return res.json(result);
  } catch {
    return res.status(503).json({ error: "GUEST_PLANNER_CATALOG_UNAVAILABLE" });
  }
});

guestPlannerRouter.post("/preview", previewLimit, async (req, res) => {
  const parsed = guestPlannerInputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "GUEST_PLANNER_INVALID_INPUT" });
  try {
    const input = await resolveGuestDeparture(parsed.data);
    const places = await loadGuestPlannerPlaces(input);
    const forceProviderFailure = process.env.APP_ENV === "qa" && req.header("x-qa-routing-mode") === "timeout";
    const route = await buildGuestRoutePreview(input, places, { forceProviderFailure });
    const responseNow = Date.now();
    const signedAt = process.env.APP_ENV === "qa" && req.header("x-qa-draft-mode") === "expired"
      ? responseNow - GUEST_PLANNER_DRAFT_TTL_MS - 1_000
      : responseNow;
    const token = signGuestPlannerDraft(input, { now: signedAt });
    return res.json({
      draft: { token, expiresAt: new Date(signedAt + GUEST_PLANNER_DRAFT_TTL_MS).toISOString() },
      plan: {
        departure: input.departure,
        destination: input.destination,
        startDate: input.startDate,
        endDate: input.endDate,
        travelers: input.travelers,
        budget: input.budget,
        currency: "BYN",
        places,
        route,
      },
    });
  } catch (error) {
    const mapped = plannerError(error);
    return res.status(mapped.status).json({ error: mapped.code });
  }
});

const importSchema = z.object({
  token: z.string().min(20).max(16 * 1_024),
  confirm: z.literal(true),
});

guestPlannerRouter.post("/import", importLimit, requireAuth, async (req: AuthedRequest, res) => {
  const parsed = importSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "GUEST_PLANNER_IMPORT_NOT_CONFIRMED" });
  try {
    const draft = verifyGuestPlannerDraft(parsed.data.token);
    const input = guestPlannerInputSchema.parse(draft.input);
    const places = await loadGuestPlannerPlaces(input);
    const result = await importGuestPlannerTrip(req.user!.sub, input, places);
    return res.status(result.created ? 201 : 200).json(result);
  } catch (error) {
    const raw = error instanceof Error ? error.message : "";
    if (/expired/i.test(raw)) return res.status(410).json({ error: "GUEST_PLANNER_DRAFT_EXPIRED" });
    if (/signature|payload|lifetime|too large/i.test(raw) || error instanceof z.ZodError) {
      return res.status(400).json({ error: "GUEST_PLANNER_DRAFT_INVALID" });
    }
    const mapped = plannerError(error);
    if (mapped.status >= 500) console.error("[guest-planner] import failed", error);
    return res.status(mapped.status).json({ error: mapped.code });
  }
});
