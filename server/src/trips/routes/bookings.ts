import { Router } from "express";
import { z } from "zod";
import { lockTrip, query, runInTransaction, type DbClient } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { loadBookingsSection } from "../sectionLoaders.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { rebuildCalendarFromRouteInTx } from "../calendarFromRoute.js";
import {
  removeBookingBudgetExpense,
  syncConfirmedBookingToBudget,
} from "../bookingBudgetSync.js";

export const bookingsRouter = Router({ mergeParams: true });

type BookingRow = {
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
};

function bookingToApi(row: BookingRow) {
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

type BookingChange =
  | { ok: true; row: BookingRow; affectsPlan: boolean }
  | { ok: false; status: number; error: string; code?: string };

/**
 * A booking, its budget expense and its calendar event change together or not
 * at all. Everyone in the trip is notified after the commit.
 */
async function changeTripBookings(
  tripId: string,
  change: (client: DbClient) => Promise<BookingChange>
): Promise<BookingChange> {
  const result = await runInTransaction(async (client): Promise<BookingChange> => {
    if (!(await lockTrip(client, tripId))) return { ok: false, status: 404, error: "Trip not found" };
    const changed = await change(client);
    if (!changed.ok) return changed;
    if (changed.affectsPlan) await rebuildCalendarFromRouteInTx(client, tripId);
    await touchTrip(tripId);
    return changed;
  });
  if (result.ok) {
    if (result.affectsPlan) {
      hub.broadcast(tripId, { type: "calendar_updated" });
      hub.broadcast(tripId, { type: "budget_updated" });
    }
    hub.broadcast(tripId, { type: "booking_updated" });
  }
  return result;
}

bookingsRouter.post("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = bookingCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const id = uuid();
  const status = parsed.data.status ?? "pending";
  const paidBy = parsed.data.paid_by ?? parsed.data.paidBy ?? req.user!.sub;
  const splitWith = parsed.data.split_with ?? parsed.data.splitWith ?? [];
  if (status === "confirmed" && parsed.data.amount <= 0) {
    return res.status(400).json({ error: "Confirmed booking requires a positive amount", code: "BOOKING_AMOUNT_INVALID" });
  }

  const result = await changeTripBookings(tripId, async (client): Promise<BookingChange> => {
    const participantError = await validateBookingParticipants(tripId, req.user!.sub, access.role, paidBy, splitWith);
    if (participantError) return { ok: false, ...participantError, error: "Invalid booking participants" };

    const inserted = await client.query<BookingRow>(
      `INSERT INTO trip_bookings (
         id, trip_id, type, category, title, description, amount, currency,
         paid_by, split_with, status, details_json, transport_mode, offer_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14)
       RETURNING *`,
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
        status,
        JSON.stringify(parsed.data.details ?? {}),
        parsed.data.transport_mode ?? null,
        parsed.data.offer_id ?? null,
      ]
    );
    const row = inserted.rows[0]!;
    if (status === "confirmed") await syncConfirmedBookingToBudget(tripId, row);
    return { ok: true, row, affectsPlan: status === "confirmed" };
  });

  if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
  res.status(201).json(bookingToApi(result.row));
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
  const patch = parsed.data;

  const result = await changeTripBookings(tripId, async (client): Promise<BookingChange> => {
    const found = await client.query<BookingRow>(
      "SELECT * FROM trip_bookings WHERE id = $1 AND trip_id = $2 FOR UPDATE",
      [req.params.bookingId, tripId]
    );
    const booking = found.rows[0];
    if (!booking) return { ok: false, status: 404, error: "Booking not found" };

    const oldStatus = booking.status;
    const newStatus = patch.status ?? oldStatus;
    if (newStatus === "confirmed" && (patch.amount ?? Number(booking.amount)) <= 0) {
      return { ok: false, status: 400, error: "Confirmed booking requires a positive amount", code: "BOOKING_AMOUNT_INVALID" };
    }
    const paidBy = patch.paid_by ?? patch.paidBy;
    const splitWith = patch.split_with ?? patch.splitWith;
    const participantError = await validateBookingParticipants(
      tripId,
      req.user!.sub,
      access.role,
      paidBy ?? booking.paid_by,
      splitWith ?? booking.split_with ?? []
    );
    if (participantError) return { ok: false, ...participantError, error: "Invalid booking participants" };

    const changes: Array<[column: string, value: unknown]> = ([
      ["status", patch.status],
      ["type", patch.type],
      ["category", patch.category],
      ["title", patch.title],
      ["description", patch.description],
      ["amount", patch.amount],
      ["currency", patch.currency],
      ["paid_by", paidBy],
      ["split_with", splitWith],
      ["details_json", patch.details === undefined ? undefined : JSON.stringify(patch.details)],
      ["transport_mode", patch.transport_mode],
      ["offer_id", patch.offer_id],
    ] satisfies Array<[string, unknown]>).filter(([, value]) => value !== undefined);

    let row = booking;
    if (changes.length > 0) {
      const updated = await client.query<BookingRow>(
        `UPDATE trip_bookings
         SET ${changes.map(([column], index) => `${column} = $${index + 3}`).join(", ")}, updated_at = now()
         WHERE id = $1 AND trip_id = $2
         RETURNING *`,
        [booking.id, tripId, ...changes.map(([, value]) => value)]
      );
      row = updated.rows[0]!;
    }

    // Confirmed bookings mirror their mutable fields into budget_expenses.
    // Recreate the mirror so amount/currency/category/title/paid-by edits cannot
    // leave stale budget totals behind.
    if (oldStatus === "confirmed") await removeBookingBudgetExpense(tripId, row.id);
    if (newStatus === "confirmed") await syncConfirmedBookingToBudget(tripId, row);
    return { ok: true, row, affectsPlan: oldStatus === "confirmed" || newStatus === "confirmed" };
  });

  if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
  res.json(bookingToApi(result.row));
});

bookingsRouter.delete("/:bookingId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const result = await changeTripBookings(tripId, async (client): Promise<BookingChange> => {
    const deleted = await client.query<BookingRow>(
      "DELETE FROM trip_bookings WHERE id = $1 AND trip_id = $2 RETURNING *",
      [req.params.bookingId, tripId]
    );
    const row = deleted.rows[0];
    if (!row) return { ok: false, status: 404, error: "Booking not found" };
    if (row.status === "confirmed") await removeBookingBudgetExpense(tripId, row.id);
    return { ok: true, row, affectsPlan: row.status === "confirmed" };
  });

  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.status(204).end();
});
