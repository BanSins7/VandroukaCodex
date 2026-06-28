import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { rebuildCalendarFromRoute } from "../calendarFromRoute.js";

export const bookingsRouter = Router({ mergeParams: true });

function bookingToApi(row: {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string | null;
  amount: string;
  currency: string;
  paid_by: string;
  split_with: string[];
  status: string;
  details_json: unknown;
  transport_mode: string | null;
  offer_id: string | null;
  created_at: string;
  updated_at: string;
}) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    title: row.title,
    description: row.description ?? undefined,
    amount: Number(row.amount),
    currency: row.currency,
    paid_by: row.paid_by,
    paidBy: row.paid_by,
    split_with: row.split_with,
    splitWith: row.split_with,
    status: row.status,
    details: safeJSON(row.details_json, {}),
    transport_mode: row.transport_mode,
    offer_id: row.offer_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

bookingsRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const saved = await query<{
    id: string;
    type: string;
    category: string;
    title: string;
    description: string | null;
    amount: string;
    currency: string;
    paid_by: string;
    split_with: string[];
    status: string;
    details_json: unknown;
    transport_mode: string | null;
    offer_id: string | null;
    created_at: string;
    updated_at: string;
  }>(`SELECT * FROM trip_bookings WHERE trip_id = $1 ORDER BY created_at DESC`, [tripId]);

  const offers = await query<{ payload_json: unknown }>(
    `SELECT payload_json FROM transport_offers_cache
     WHERE (trip_id = $1 OR trip_id IS NULL) AND expires_at > now()
     ORDER BY expires_at DESC LIMIT 50`,
    [tripId]
  );

  res.json({
    saved: saved.map(bookingToApi),
    offers: offers.flatMap((o) => {
      const payload = safeJSON<unknown[]>(o.payload_json, []);
      return Array.isArray(payload) ? payload : [];
    }),
  });
});

const bookingCreateSchema = z.object({
  type: z.enum(["ticket", "hotel", "transfer", "activity", "food", "other"]),
  category: z.string(),
  title: z.string().min(1),
  description: z.string().optional(),
  amount: z.number(),
  currency: z.string().optional(),
  paid_by: z.string().optional(),
  paidBy: z.string().optional(),
  split_with: z.array(z.string()).optional(),
  splitWith: z.array(z.string()).optional(),
  status: z.enum(["pending", "confirmed", "cancelled"]).optional(),
  details: z.record(z.unknown()).optional(),
  transport_mode: z.string().optional(),
  offer_id: z.string().optional(),
});

bookingsRouter.post("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = bookingCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const id = uuid();
  const paidBy = parsed.data.paid_by ?? parsed.data.paidBy ?? req.user!.sub;
  const splitWith = parsed.data.split_with ?? parsed.data.splitWith ?? [];

  await query(
    `INSERT INTO trip_bookings (
       id, trip_id, type, category, title, description, amount, currency,
       paid_by, split_with, status, details_json, transport_mode, offer_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14)`,
    [
      id,
      tripId,
      parsed.data.type,
      parsed.data.category,
      parsed.data.title,
      parsed.data.description ?? null,
      parsed.data.amount,
      parsed.data.currency ?? access.trip.currency ?? "USD",
      paidBy,
      splitWith,
      parsed.data.status ?? "pending",
      JSON.stringify(parsed.data.details ?? {}),
      parsed.data.transport_mode ?? null,
      parsed.data.offer_id ?? null,
    ]
  );

  const row = await queryOne<{
    id: string;
    type: string;
    category: string;
    title: string;
    description: string | null;
    amount: string;
    currency: string;
    paid_by: string;
    split_with: string[];
    status: string;
    details_json: unknown;
    transport_mode: string | null;
    offer_id: string | null;
    created_at: string;
    updated_at: string;
  }>("SELECT * FROM trip_bookings WHERE id = $1", [id]);
  await touchTrip(tripId);
  const createdStatus = parsed.data.status ?? "pending";
  if (createdStatus === "confirmed") {
    await rebuildCalendarFromRoute(tripId);
  } else {
    hub.broadcast(tripId, { type: "booking_updated" });
  }
  res.status(201).json(bookingToApi(row!));
});

bookingsRouter.patch("/:bookingId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const status = z.enum(["pending", "confirmed", "cancelled"]).optional().parse(req.body?.status);
  if (!status) return res.status(400).json({ error: "Invalid payload" });

  await query(
    "UPDATE trip_bookings SET status = $1, updated_at = now() WHERE id = $2 AND trip_id = $3",
    [status, req.params.bookingId, tripId]
  );

  const row = await queryOne<{
    id: string;
    type: string;
    category: string;
    title: string;
    description: string | null;
    amount: string;
    currency: string;
    paid_by: string;
    split_with: string[];
    status: string;
    details_json: unknown;
    transport_mode: string | null;
    offer_id: string | null;
    created_at: string;
    updated_at: string;
  }>("SELECT * FROM trip_bookings WHERE id = $1 AND trip_id = $2", [
    req.params.bookingId,
    tripId,
  ]);
  if (!row) return res.status(404).json({ error: "Booking not found" });

  await touchTrip(tripId);
  if (status === "confirmed") {
    await rebuildCalendarFromRoute(tripId);
  } else {
    hub.broadcast(tripId, { type: "booking_updated" });
  }
  res.json(bookingToApi(row));
});
