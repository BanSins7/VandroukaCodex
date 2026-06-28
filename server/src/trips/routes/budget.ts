import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { tripMembers } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";

export const budgetRouter = Router({ mergeParams: true });

function computeBalances(
  expenses: Array<{ paid_by: string; amount: string; split_with: string[] }>,
  members: Array<{ id: string; name: string; avatar?: string }>,
  currentUserId: string
) {
  const net: Record<string, number> = {};
  for (const m of members) net[m.id] = 0;

  for (const exp of expenses) {
    const amount = Number(exp.amount);
    const splitWith = exp.split_with.length > 0 ? exp.split_with : [exp.paid_by];
    const share = amount / splitWith.length;
    for (const uid of splitWith) {
      if (net[uid] !== undefined) net[uid] -= share;
    }
    if (net[exp.paid_by] !== undefined) net[exp.paid_by] += amount;
  }

  return members
    .filter((m) => m.id !== currentUserId)
    .map((m) => {
      const diff = net[currentUserId] - net[m.id];
      let status: "owes_you" | "you_owe" | "settled" = "settled";
      if (diff > 0.01) status = "owes_you";
      else if (diff < -0.01) status = "you_owe";
      return {
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        status,
        amount: Math.abs(diff),
      };
    });
}

budgetRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const trip = access.trip;
  const categories = await query<{
    id: string;
    limit_amount: string;
    spent_amount: string;
  }>("SELECT id, limit_amount, spent_amount FROM budget_categories WHERE trip_id = $1", [tripId]);

  const expenses = await query<{
    id: string;
    category_id: string;
    title: string;
    paid_by: string;
    amount: string;
    currency: string;
    split_with: string[];
    created_at: string;
  }>(
    `SELECT id, category_id, title, paid_by, amount, currency, split_with, created_at
     FROM budget_expenses WHERE trip_id = $1 ORDER BY created_at DESC`,
    [tripId]
  );

  const members = await tripMembers(tripId);
  const totalSpent = categories.reduce((s, c) => s + Number(c.spent_amount), 0);

  res.json({
    currency: trip.currency ?? "USD",
    total_budget: Number(trip.total_budget),
    total_spent: totalSpent,
    traveler_count: members.length,
    categories: categories.map((c) => ({
      id: c.id,
      spent: Number(c.spent_amount),
      limit: Number(c.limit_amount),
    })),
    balances: computeBalances(expenses, members, req.user!.sub),
    expenses: expenses.map((e) => ({
      id: e.id,
      category_id: e.category_id,
      categoryId: e.category_id,
      title: e.title,
      paid_by: e.paid_by,
      paidBy: e.paid_by,
      amount: Number(e.amount),
      currency: e.currency,
      split_with: e.split_with,
      splitWith: e.split_with,
      created_at: e.created_at,
      createdAt: e.created_at,
    })),
  });
});

const budgetPatchSchema = z.object({
  total_budget: z.number().optional(),
  totalBudget: z.number().optional(),
  categories: z
    .array(
      z.object({
        id: z.string(),
        limit: z.number().optional(),
        spent: z.number().optional(),
      })
    )
    .optional(),
});

budgetRouter.patch("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = budgetPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const totalBudget = parsed.data.total_budget ?? parsed.data.totalBudget;
  if (typeof totalBudget === "number") {
    await query("UPDATE trips SET total_budget = $1, updated_at = now() WHERE id = $2", [
      totalBudget,
      tripId,
    ]);
  }

  if (parsed.data.categories) {
    for (const cat of parsed.data.categories) {
      await query(
        `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (trip_id, id)
         DO UPDATE SET
           limit_amount = COALESCE(EXCLUDED.limit_amount, budget_categories.limit_amount),
           spent_amount = COALESCE(EXCLUDED.spent_amount, budget_categories.spent_amount)`,
        [tripId, cat.id, cat.limit ?? 0, cat.spent ?? 0]
      );
    }
  }

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "budget_updated" });

  const trip = await queryOne<{ total_budget: string; currency: string }>(
    "SELECT total_budget, currency FROM trips WHERE id = $1",
    [tripId]
  );
  const categories = await query<{
    id: string;
    limit_amount: string;
    spent_amount: string;
  }>("SELECT id, limit_amount, spent_amount FROM budget_categories WHERE trip_id = $1", [tripId]);
  const expenses = await query<{
    id: string;
    category_id: string;
    title: string;
    paid_by: string;
    amount: string;
    currency: string;
    split_with: string[];
    created_at: string;
  }>(
    `SELECT id, category_id, title, paid_by, amount, currency, split_with, created_at
     FROM budget_expenses WHERE trip_id = $1 ORDER BY created_at DESC`,
    [tripId]
  );
  const members = await tripMembers(tripId);
  const totalSpent = categories.reduce((s, c) => s + Number(c.spent_amount), 0);

  res.json({
    currency: trip?.currency ?? "USD",
    total_budget: Number(trip?.total_budget ?? 0),
    total_spent: totalSpent,
    traveler_count: members.length,
    categories: categories.map((c) => ({
      id: c.id,
      spent: Number(c.spent_amount),
      limit: Number(c.limit_amount),
    })),
    balances: computeBalances(expenses, members, req.user!.sub),
    expenses: expenses.map((e) => ({
      id: e.id,
      category_id: e.category_id,
      categoryId: e.category_id,
      title: e.title,
      paid_by: e.paid_by,
      paidBy: e.paid_by,
      amount: Number(e.amount),
      currency: e.currency,
      split_with: e.split_with,
      splitWith: e.split_with,
      created_at: e.created_at,
      createdAt: e.created_at,
    })),
  });
});

const expenseSchema = z.object({
  category_id: z.string().optional(),
  categoryId: z.string().optional(),
  title: z.string().min(1),
  amount: z.number().positive(),
  currency: z.string().optional(),
  paid_by: z.string().optional(),
  paidBy: z.string().optional(),
  split_with: z.array(z.string()).optional(),
  splitWith: z.array(z.string()).optional(),
});

budgetRouter.post("/expenses", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const categoryId = parsed.data.category_id ?? parsed.data.categoryId ?? "other";
  const paidBy = parsed.data.paid_by ?? parsed.data.paidBy ?? req.user!.sub;
  const splitWith = parsed.data.split_with ?? parsed.data.splitWith ?? [];
  const currency = parsed.data.currency ?? access.trip.currency ?? "USD";
  const id = uuid();

  await query(
    `INSERT INTO budget_expenses (id, trip_id, category_id, title, amount, currency, paid_by, split_with)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, tripId, categoryId, parsed.data.title, parsed.data.amount, currency, paidBy, splitWith]
  );

  await query(
    `UPDATE budget_categories SET spent_amount = spent_amount + $1
     WHERE trip_id = $2 AND id = $3`,
    [parsed.data.amount, tripId, categoryId]
  );

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "budget_updated" });
  res.status(201).json({ id });
});
