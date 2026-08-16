import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { uuid } from "../lib/ids.js";
import { emailSupportAddress, isEmailDeliveryConfigured, sendMail } from "../lib/email.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { getEffectiveBillingAccess } from "../billing/service.js";

export const escortRouter = Router();

const contactSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
});

const baseSchema = z.object({
  subtype: z.enum(["flight", "hotel", "transfer"]),
  tripId: z.string().optional().nullable(),
  contact: contactSchema,
  comment: z.string().optional(),
});

const flightSchema = baseSchema.extend({
  fromCity: z.string().optional(),
  toCity: z.string().optional(),
  departDate: z.string().optional(),
  returnDate: z.string().optional(),
  passengers: z.string().optional(),
  preferences: z.string().optional(),
});

const hotelSchema = baseSchema.extend({
  city: z.string().optional(),
  checkIn: z.string().optional(),
  checkOut: z.string().optional(),
  guests: z.string().optional(),
  rooms: z.string().optional(),
  preferences: z.string().optional(),
});

const transferSchema = baseSchema.extend({
  transferDate: z.string().optional(),
  pickup: z.string().optional(),
  destination: z.string().optional(),
  passengerCount: z.string().optional(),
  preferences: z.string().optional(),
});

const escortSchema = z.union([flightSchema, hotelSchema, transferSchema]);

function extractFormFields(body: Record<string, unknown>): Record<string, string> {
  const fields: Record<string, string> = {};
  const skip = new Set(["subtype", "tripId", "contact", "comment"]);
  for (const [key, val] of Object.entries(body)) {
    if (skip.has(key)) continue;
    if (typeof val === "string" && val.trim()) {
      fields[key] = val.trim();
    }
  }
  return fields;
}

async function notifyEscortRequest(id: string, subtype: string, contact: { name: string; email: string; phone?: string }, formFields: Record<string, string>, comment?: string) {
  const support = emailSupportAddress();
  if (!isEmailDeliveryConfigured()) {
    console.log(`[escort] new request ${id} (${subtype}) from ${contact.name} <${contact.email}>`);
    return;
  }
  try {
    const fieldsText = Object.entries(formFields)
      .map(([k, v]) => `  ${k}: ${v}`)
      .join("\n");
    const sent = await sendMail({
      to: support,
      replyTo: contact.email,
      subject: `[Заявка на сопровождение] ${subtype} — ${contact.name}`,
      text: `Заявка #${id}\nТип: ${subtype}\n\nКонтакт:\n  Имя: ${contact.name}\n  Email: ${contact.email}\n  Телефон: ${contact.phone ?? "—"}\n\nДанные формы:\n${fieldsText}\n${comment ? `\nКомментарий: ${comment}` : ""}`,
    });
    if (!sent) throw new Error("Email delivery failed");
  } catch (err) {
    console.warn("[escort] notification email failed:", err);
  }
}

escortRouter.post("/", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = escortSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload", details: parsed.error.flatten() });

  const body = parsed.data;

  try {
    const access = await getEffectiveBillingAccess(req.user!.sub, body.tripId ?? null);
    if (access.tier !== "ESCORT") {
      return res.status(402).json({
        error: "Escort subscription is required",
        code: "ESCORT_SUBSCRIPTION_REQUIRED",
      });
    }
  } catch (error) {
    const candidate = error as { status?: number; code?: string; message?: string };
    return res.status(candidate.status ?? 403).json({
      error: candidate.message ?? "Escort access unavailable",
      code: candidate.code ?? "ESCORT_ACCESS_UNAVAILABLE",
    });
  }

  const formFields = extractFormFields(req.body as Record<string, unknown>);
  const id = uuid();

  await query(
    `INSERT INTO escort_requests (id, requester_user_id, subtype, trip_id, contact_json, form_fields_json, comment)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [
      id,
      req.user!.sub,
      body.subtype,
      body.tripId ?? null,
      JSON.stringify(body.contact),
      JSON.stringify(formFields),
      body.comment ?? null,
    ]
  );

  void notifyEscortRequest(id, body.subtype, body.contact, formFields, body.comment).catch(() => {});

  res.status(201).json({ ok: true, id });
});
