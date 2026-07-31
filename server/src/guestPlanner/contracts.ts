import crypto from "node:crypto";
import { z } from "zod";

export const GUEST_PLANNER_DRAFT_VERSION = 1 as const;
export const GUEST_PLANNER_DRAFT_TTL_MS = 2 * 60 * 60 * 1_000;
export const GUEST_PLANNER_MAX_TOKEN_BYTES = 16 * 1_024;

export const guestPlannerDestinations = [
  "belarus",
  "minsk",
  "minsk-region",
  "brest-region",
  "grodno-region",
  "vitebsk-region",
  "gomel-region",
  "mogilev-region",
] as const;

export const guestPlannerInterests = ["culture", "nature", "food", "entertainment"] as const;
export const guestPlannerLocales = ["ru", "en", "be", "zh"] as const;

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalid date").refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "invalid date");

const departureSchema = z.object({
  label: z.string().trim().min(2).max(160),
  country: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(120).optional().default(""),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
}).superRefine((value, ctx) => {
  if ((value.lat === undefined) !== (value.lng === undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "departure coordinates must be paired" });
  }
  if (value.lat === 0 && value.lng === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "null island is not allowed" });
  }
});

export const guestPlannerInputSchema = z.object({
  draftId: z.string().uuid(),
  departure: departureSchema,
  destination: z.enum(guestPlannerDestinations),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  travelers: z.number().int().min(1).max(8),
  budget: z.number().int().min(0).max(1_000_000),
  interests: z.array(z.enum(guestPlannerInterests)).max(4).default([]).refine(
    (values) => new Set(values).size === values.length,
    "duplicate interests",
  ),
  poiIds: z.array(z.string().trim().min(1).max(160)).min(1).max(5).refine(
    (values) => new Set(values).size === values.length,
    "duplicate POIs",
  ),
  locale: z.enum(guestPlannerLocales),
}).superRefine((value, ctx) => {
  const start = Date.parse(`${value.startDate}T00:00:00.000Z`);
  const end = Date.parse(`${value.endDate}T00:00:00.000Z`);
  if (end < start) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "end date precedes start date" });
  }
  if (end - start > 60 * 24 * 60 * 60 * 1_000) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "trip exceeds 60 days" });
  }
});

export type GuestPlannerInput = z.infer<typeof guestPlannerInputSchema>;

const signedDraftSchema = z.object({
  version: z.literal(GUEST_PLANNER_DRAFT_VERSION),
  issuedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().positive(),
  input: guestPlannerInputSchema,
});

export type SignedGuestPlannerDraft = z.infer<typeof signedDraftSchema>;

type DraftCryptoOptions = { now?: number; secret?: string };

function signingSecret(explicit?: string): Buffer {
  const source = explicit ?? process.env.JWT_SECRET;
  if (!source || source.length < 16) throw new Error("Guest planner signing secret is unavailable");
  return crypto.createHash("sha256").update("vandrouka:guest-planner:v1\0").update(source).digest();
}

function signatureFor(payload: string, secret?: string): string {
  return crypto.createHmac("sha256", signingSecret(secret)).update(payload).digest("base64url");
}

export function signGuestPlannerDraft(
  input: GuestPlannerInput,
  options: DraftCryptoOptions = {},
): string {
  const normalized = guestPlannerInputSchema.parse(input);
  const issuedAt = options.now ?? Date.now();
  const payload: SignedGuestPlannerDraft = {
    version: GUEST_PLANNER_DRAFT_VERSION,
    issuedAt,
    expiresAt: issuedAt + GUEST_PLANNER_DRAFT_TTL_MS,
    input: normalized,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const token = `${encoded}.${signatureFor(encoded, options.secret)}`;
  if (Buffer.byteLength(token, "utf8") > GUEST_PLANNER_MAX_TOKEN_BYTES) {
    throw new Error("Guest planner draft is too large");
  }
  return token;
}

export function verifyGuestPlannerDraft(
  token: string,
  options: DraftCryptoOptions = {},
): SignedGuestPlannerDraft {
  if (Buffer.byteLength(token, "utf8") > GUEST_PLANNER_MAX_TOKEN_BYTES) {
    throw new Error("Guest planner draft is too large");
  }
  const [encoded, provided, extra] = token.split(".");
  if (!encoded || !provided || extra !== undefined) throw new Error("Guest planner draft signature is invalid");

  const expected = signatureFor(encoded, options.secret);
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  if (expectedBytes.length !== providedBytes.length || !crypto.timingSafeEqual(expectedBytes, providedBytes)) {
    throw new Error("Guest planner draft signature is invalid");
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new Error("Guest planner draft payload is invalid");
  }
  const draft = signedDraftSchema.parse(decoded);
  const now = options.now ?? Date.now();
  if (draft.expiresAt <= now) throw new Error("Guest planner draft expired");
  if (draft.issuedAt > now + 60_000 || draft.expiresAt - draft.issuedAt > GUEST_PLANNER_DRAFT_TTL_MS) {
    throw new Error("Guest planner draft lifetime is invalid");
  }
  return draft;
}

export function isGuestPoiInsideBelarus(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 51.2 && lat <= 56.2 && lng >= 23.1 && lng <= 32.9;
}
