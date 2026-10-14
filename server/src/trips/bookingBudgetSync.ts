import { query, withTransaction, type DbClient } from "../db.js";

const BUDGET_CATEGORY_MAP: Record<string, string> = {
  transport: "transport",
  accommodation: "accommodation",
  hotel: "accommodation",
  food: "food",
  activity: "activities",
  activities: "activities",
  ticket: "transport",
  transfer: "transport",
  other: "other",
};

export function bookingBudgetExpenseId(bookingId: string): string {
  return `booking-expense-${bookingId}`;
}

function resolveBudgetCategory(bookingCategory: string, bookingType: string): string {
  const mapped = BUDGET_CATEGORY_MAP[bookingCategory.toLowerCase()];
  if (mapped) return mapped;
  if (bookingType === "hotel") return "accommodation";
  if (bookingType === "ticket" || bookingType === "transfer") return "transport";
  if (bookingType === "food") return "food";
  if (bookingType === "activity") return "activities";
  return "other";
}

async function ensureBudgetCategoryInTx(client: DbClient, tripId: string, categoryId: string): Promise<void> {
  await client.query(
    `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
     VALUES ($1, $2, 0, 0) ON CONFLICT DO NOTHING`,
    [tripId, categoryId]
  );
}

type BookingBudgetRow = {
  id: string;
  type: string;
  category: string;
  title: string;
  amount: string | number;
  currency: string;
  paid_by: string;
  split_with: string[];
  status: string;
};

/** Atomically sync booking and its expense when called inside the booking transaction. */
export async function syncConfirmedBookingToBudgetInTx(
  client: DbClient, tripId: string, booking: BookingBudgetRow
): Promise<void> {
  if (booking.status !== "confirmed") return;
  const amount = Number(booking.amount);
  if (!Number.isFinite(amount) || amount <= 0) return;
  const categoryId = resolveBudgetCategory(booking.category, booking.type);
  await ensureBudgetCategoryInTx(client, tripId, categoryId);
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO budget_expenses (id, trip_id, category_id, title, amount, currency, paid_by, split_with)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [bookingBudgetExpenseId(booking.id), tripId, categoryId, booking.title, amount,
      booking.currency, booking.paid_by, booking.split_with ?? []]
  );
  if (inserted.rowCount) {
    await client.query(
      `UPDATE budget_categories SET spent_amount = spent_amount + $1
       WHERE trip_id = $2 AND id = $3`,
      [amount, tripId, categoryId]
    );
  }
}

export async function removeBookingBudgetExpenseInTx(
  client: DbClient, tripId: string, bookingId: string
): Promise<void> {
  const deleted = await client.query<{ amount: string; category_id: string }>(
    "DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2 RETURNING amount, category_id",
    [bookingBudgetExpenseId(bookingId), tripId]
  );
  const expense = deleted.rows[0];
  if (!expense) return;
  await client.query(
    `UPDATE budget_categories SET spent_amount = GREATEST(0, spent_amount - $1)
     WHERE trip_id = $2 AND id = $3`,
    [Number(expense.amount), tripId, expense.category_id]
  );
}

/** Keep standalone sync/backfill atomic too. */
export async function syncConfirmedBookingToBudget(
  tripId: string, booking: BookingBudgetRow
): Promise<void> {
  await withTransaction(async (client) => syncConfirmedBookingToBudgetInTx(client, tripId, booking));
}

export async function removeBookingBudgetExpense(tripId: string, bookingId: string): Promise<void> {
  await withTransaction(async (client) => removeBookingBudgetExpenseInTx(client, tripId, bookingId));
}

/** Backfill expenses for tickets bought before budget sync existed. */
export async function backfillConfirmedBookingsToBudget(tripId: string): Promise<void> {
  const bookings = await query<BookingBudgetRow>(
    `SELECT id, type, category, title, amount, currency, paid_by, split_with, status
     FROM trip_bookings
     WHERE trip_id = $1 AND status = 'confirmed'`,
    [tripId]
  );

  for (const booking of bookings) {
    await syncConfirmedBookingToBudget(tripId, booking);
  }
}
