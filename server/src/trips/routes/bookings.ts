import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { loadBookingsSection } from "../sectionLoaders.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { rebuildCalendarFromRoute } from "../calendarFromRoute.js";
import {
  backfillConfirmedBookingsToBudget,
  removeBookingBudgetExpense,
  syncConfirmedBookingToBudget,
} from "../bookingBudgetSync.js";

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

  res.json(await loadBookingsSection(tripId));
});

const bookingCreateSchema = z.object({
  type: z.enum(["ticket", "hotel", "transfer", "activity", "food", "other"]),
  category: z.string(),
  title: z.string().min(1),
  description: z.string().optional(),
  amount: z.number().finite().min(0).max(1_000_000),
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

/** Same active-participant boundary as the group expense ledger. */
async function validateBookingParticipants(
  tripId: string, actorId: string, actorRole: string,
  paidBy: string, splitWith: string[]
): Promise<{ status: number; code: string } | null> {
  if (actorRole === "member" && paidBy !== actorId) {
    return { status: 403, code: "BOOKING_PAYER_FORBIDDEN" };
  }
  if (splitWith.length > 30 || new Set(splitWith).size !== splitWith.length) {
    return { status: 400, code: "BOOKING_SPLIT_INVALID" };
  }
  const active = await query<{ user_id: string }>(
    `SELECT user_id FROM trip_members
     WHERE trip_id = $1 AND COALESCE(status, 'active') NOT IN ('removed','left','declined','inactive')`,
    [tripId]
  );
  const memberIds = new Set(active.map((row) => row.user_id));
  if (!memberIds.has(paidBy) || splitWith.some((id) => !memberIds.has(id))) {
    return { status: 400, code: "BOOKING_PARTICIPANT_NOT_FOUND" };
  }
  return null;
}

bookingsRouter.post("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = bookingCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const id = uuid();
  const paidBy = parsed.data.paid_by ?? parsed.data.paidBy ?? req.user!.sub;
  const splitWith = parsed.data.split_with ?? parsed.data.splitWith ?? [];
  if ((parsed.data.status ?? "pending") === "confirmed" && parsed.data.amount <= 0) {
    return res.status(400).json({ error: "Confirmed booking requires a positive amount", code: "BOOKING_AMOUNT_INVALID" });
  }
  const participantError = await validateBookingParticipants(tripId, req.user!.sub, access.role, paidBy, splitWith);
  if (participantError) return res.status(participantError.status).json({ error: "Invalid booking participants", code: participantError.code });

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
    await syncConfirmedBookingToBudget(tripId, row!);
    await rebuildCalendarFromRoute(tripId);
    hub.broadcast(tripId, { type: "budget_updated" });
  }
  hub.broadcast(tripId, { type: "booking_updated" });
  res.status(201).json(bookingToApi(row!));
});

const bookingPatchSchema = z.object({
  status: z.enum(["pending", "confirmed", "cancelled"]).optional(),
  type: z.enum(["ticket", "hotel", "transfer", "activity", "food", "other"]).optional(),
  category: z.string().optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  amount: z.number().finite().min(0).max(1_000_000).optional(),
  currency: z.string().optional(),
  paid_by: z.string().optional(),
  paidBy: z.string().optional(),
  split_with: z.array(z.string()).optional(),
  splitWith: z.array(z.string()).optional(),
  details: z.record(z.unknown()).optional(),
  transport_mode: z.string().optional(),
  offer_id: z.string().optional(),
});

bookingsRouter.patch("/:bookingId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = bookingPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const booking = await queryOne<{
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
  if (!booking) return res.status(404).json({ error: "Booking not found" });

  const oldStatus = booking.status;
  const newStatus = parsed.data.status ?? oldStatus;
  const effectiveAmount = parsed.data.amount ?? Number(booking.amount);
  if (newStatus === "confirmed" && effectiveAmount <= 0) {
    return res.status(400).json({ error: "Confirmed booking requires a positive amount", code: "BOOKING_AMOUNT_INVALID" });
  }
  const updatedPayer = parsed.data.paid_by ?? parsed.data.paidBy ?? booking.paid_by;
  const updatedSplit = parsed.data.split_with ?? parsed.data.splitWith ?? booking.split_with ?? [];
  const participantError = await validateBookingParticipants(tripId, req.user!.sub, access.role, updatedPayer, updatedSplit);
  if (participantError) return res.status(participantError.status).json({ error: "Invalid booking participants", code: participantError.code });

  const setClauses: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  if (parsed.data.status !== undefined) { setClauses.push(`status = $${idx++}`); params.push(parsed.data.status); }
  if (parsed.data.type !== undefined) { setClauses.push(`type = $${idx++}`); params.push(parsed.data.type); }
  if (parsed.data.category !== undefined) { setClauses.push(`category = $${idx++}`); params.push(parsed.data.category); }
  if (parsed.data.title !== undefined) { setClauses.push(`title = $${idx++}`); params.push(parsed.data.title); }
  if (parsed.data.description !== undefined) { setClauses.push(`description = $${idx++}`); params.push(parsed.data.description); }
  if (parsed.data.amount !== undefined) { setClauses.push(`amount = $${idx++}`); params.push(parsed.data.amount); }
  if (parsed.data.currency !== undefined) { setClauses.push(`currency = $${idx++}`); params.push(parsed.data.currency); }
  if (parsed.data.paid_by !== undefined) { setClauses.push(`paid_by = $${idx++}`); params.push(parsed.data.paid_by); }
  else if (parsed.data.paidBy !== undefined) { setClauses.push(`paid_by = $${idx++}`); params.push(parsed.data.paidBy); }
  if (parsed.data.split_with !== undefined) { setClauses.push(`split_with = $${idx++}`); params.push(parsed.data.split_with); }
  else if (parsed.data.splitWith !== undefined) { setClauses.push(`split_with = $${idx++}`); params.push(parsed.data.splitWith); }
  if (parsed.data.details !== undefined) { setClauses.push(`details_json = $${idx++}::jsonb`); params.push(JSON.stringify(parsed.data.details)); }
  if (parsed.data.transport_mode !== undefined) { setClauses.push(`transport_mode = $${idx++}`); params.push(parsed.data.transport_mode); }
  if (parsed.data.offer_id !== undefined) { setClauses.push(`offer_id = $${idx++}`); params.push(parsed.data.offer_id); }

  if (setClauses.length > 0) {
    setClauses.push(`updated_at = now()`);
    params.push(req.params.bookingId, tripId);
    await query(
      `UPDATE trip_bookings SET ${setClauses.join(", ")} WHERE id = $${idx++} AND trip_id = $${idx++}`,
      params
    );
  }

  const updated = await queryOne<{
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
  if (!updated) return res.status(404).json({ error: "Booking not found" });

  await touchTrip(tripId);
  let budgetChanged = false;
  let calendarChanged = false;

  if (oldStatus === "confirmed" && newStatus !== "confirmed") {
    await removeBookingBudgetExpense(tripId, updated.id);
    budgetChanged = true;
    calendarChanged = true;
  } else if (newStatus === "confirmed") {
    // Confirmed bookings mirror their mutable fields into budget_expenses.
    // Recreate the mirror so amount/currency/category/title/paid-by edits cannot
    // leave stale budget totals behind.
    if (oldStatus === "confirmed") {
      await removeBookingBudgetExpense(tripId, updated.id);
    }
    await syncConfirmedBookingToBudget(tripId, updated);
    budgetChanged = true;
    calendarChanged = true;
  }

  if (calendarChanged) await rebuildCalendarFromRoute(tripId);
  if (budgetChanged) hub.broadcast(tripId, { type: "budget_updated" });
  hub.broadcast(tripId, { type: "booking_updated" });
  res.json(bookingToApi(updated));
});

bookingsRouter.delete("/:bookingId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const booking = await queryOne<{
    id: string;
    status: string;
  }>("SELECT id, status FROM trip_bookings WHERE id = $1 AND trip_id = $2", [
    req.params.bookingId,
    tripId,
  ]);
  if (!booking) return res.status(404).json({ error: "Booking not found" });

  if (booking.status === "confirmed") {
    await removeBookingBudgetExpense(tripId, booking.id);
  }

  await query("DELETE FROM trip_bookings WHERE id = $1 AND trip_id = $2", [
    req.params.bookingId,
    tripId,
  ]);

  await touchTrip(tripId);
  if (booking.status === "confirmed") {
    await rebuildCalendarFromRoute(tripId);
    hub.broadcast(tripId, { type: "budget_updated" });
  }
  hub.broadcast(tripId, { type: "booking_updated" });
  res.status(204).end();
});
