import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { TripRow } from "../../db/types.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { loadBudgetSection } from "../sectionLoaders.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { convertCurrency } from "../../lib/currency.js";

export const budgetRouter = Router({ mergeParams: true });

budgetRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  res.json(await loadBudgetSection(tripId, req.user!.sub, access.trip));
});

const budgetPatchSchema = z.object({
  total_budget: z.number().min(0).max(100_000_000).optional(),
  totalBudget: z.number().min(0).max(100_000_000).optional(),
  currency: z.string().optional(),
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
  const nextCurrency = parsed.data.currency;
  const currentCurrency = access.trip.currency ?? "BYN";
  const budgetCurrency = nextCurrency ?? currentCurrency;
  if (
    typeof totalBudget === "number" &&
    convertCurrency(totalBudget, budgetCurrency, "BYN") > 1_000_000
  ) {
    return res.status(400).json({ error: "Budget exceeds 1,000,000 BYN equivalent" });
  }
  if (nextCurrency && nextCurrency !== currentCurrency) {
    const expenses = await query<{ id: string; amount: string }>(
      "SELECT id, amount FROM budget_expenses WHERE trip_id = $1",
      [tripId],
    );
    for (const expense of expenses) {
      await query(
        "UPDATE budget_expenses SET amount = $1, currency = $2 WHERE id = $3 AND trip_id = $4",
        [
          Math.round(convertCurrency(Number(expense.amount), currentCurrency, nextCurrency) * 100) / 100,
          nextCurrency,
          expense.id,
          tripId,
        ],
      );
    }

    if (!parsed.data.categories) {
      const categories = await query<{ id: string; limit_amount: string; spent_amount: string }>(
        "SELECT id, limit_amount, spent_amount FROM budget_categories WHERE trip_id = $1",
        [tripId],
      );
      for (const category of categories) {
        await query(
          `UPDATE budget_categories SET limit_amount = $1, spent_amount = $2
           WHERE trip_id = $3 AND id = $4`,
          [
            Math.round(convertCurrency(Number(category.limit_amount), currentCurrency, nextCurrency) * 100) / 100,
            Math.round(convertCurrency(Number(category.spent_amount), currentCurrency, nextCurrency) * 100) / 100,
            tripId,
            category.id,
          ],
        );
      }
    }
  }
  if (typeof totalBudget === "number" || parsed.data.currency) {
    await query(
      `UPDATE trips
       SET total_budget = COALESCE($1, total_budget),
           currency = COALESCE($2, currency),
           updated_at = now()
       WHERE id = $3`,
      [typeof totalBudget === "number" ? totalBudget : null, parsed.data.currency ?? null, tripId]
    );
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

  const trip = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [tripId]);
  if (!trip) return res.status(404).json({ error: "Trip not found" });
  res.json(await loadBudgetSection(tripId, req.user!.sub, trip));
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

const expensePatchSchema = z.object({
  title: z.string().min(1).optional(),
  amount: z.number().positive().optional(),
  currency: z.string().optional(),
  category_id: z.string().optional(),
  categoryId: z.string().optional(),
  paid_by: z.string().optional(),
  paidBy: z.string().optional(),
  split_with: z.array(z.string()).optional(),
  splitWith: z.array(z.string()).optional(),
  estimated: z.boolean().optional(),
});

budgetRouter.patch("/expenses/:expenseId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = expensePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const existing = await queryOne<{
    id: string;
    category_id: string;
    amount: string;
  }>("SELECT id, category_id, amount FROM budget_expenses WHERE id = $1 AND trip_id = $2", [
    req.params.expenseId,
    tripId,
  ]);
  if (!existing) return res.status(404).json({ error: "Expense not found" });

  const oldAmount = Number(existing.amount);
  const newCategoryId = parsed.data.category_id ?? parsed.data.categoryId;
  const paidBy = parsed.data.paid_by ?? parsed.data.paidBy;
  const splitWith = parsed.data.split_with ?? parsed.data.splitWith;

  const setClauses: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  if (parsed.data.title !== undefined) { setClauses.push(`title = $${idx++}`); params.push(parsed.data.title); }
  if (parsed.data.amount !== undefined) { setClauses.push(`amount = $${idx++}`); params.push(parsed.data.amount); }
  if (parsed.data.currency !== undefined) { setClauses.push(`currency = $${idx++}`); params.push(parsed.data.currency); }
  if (newCategoryId !== undefined) { setClauses.push(`category_id = $${idx++}`); params.push(newCategoryId); }
  if (paidBy !== undefined) { setClauses.push(`paid_by = $${idx++}`); params.push(paidBy); }
  if (splitWith !== undefined) { setClauses.push(`split_with = $${idx++}`); params.push(splitWith); }
  if (parsed.data.estimated !== undefined) { setClauses.push(`estimated = $${idx++}`); params.push(parsed.data.estimated); }

  if (setClauses.length > 0) {
    params.push(req.params.expenseId, tripId);
    await query(
      `UPDATE budget_expenses SET ${setClauses.join(", ")} WHERE id = $${idx++} AND trip_id = $${idx++}`,
      params
    );
  }

  if (parsed.data.amount !== undefined || newCategoryId !== undefined) {
    if (newCategoryId && newCategoryId !== existing.category_id) {
      await query(
        `UPDATE budget_categories SET spent_amount = GREATEST(0, spent_amount - $1) WHERE trip_id = $2 AND id = $3`,
        [oldAmount, tripId, existing.category_id]
      );
      await query(
        `UPDATE budget_categories SET spent_amount = spent_amount + $1 WHERE trip_id = $2 AND id = $3`,
        [parsed.data.amount ?? oldAmount, tripId, newCategoryId]
      );
    } else if (parsed.data.amount !== undefined) {
      const diff = parsed.data.amount - oldAmount;
      await query(
        `UPDATE budget_categories SET spent_amount = spent_amount + $1 WHERE trip_id = $2 AND id = $3`,
        [diff, tripId, newCategoryId ?? existing.category_id]
      );
    }
  }

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "budget_updated" });
  res.json({ ok: true });
});

budgetRouter.delete("/expenses/:expenseId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const existing = await queryOne<{
    id: string;
    category_id: string;
    amount: string;
  }>("SELECT id, category_id, amount FROM budget_expenses WHERE id = $1 AND trip_id = $2", [
    req.params.expenseId,
    tripId,
  ]);
  if (!existing) return res.status(404).json({ error: "Expense not found" });

  await query("DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2", [
    req.params.expenseId,
    tripId,
  ]);

  await query(
    `UPDATE budget_categories SET spent_amount = GREATEST(0, spent_amount - $1) WHERE trip_id = $2 AND id = $3`,
    [Number(existing.amount), tripId, existing.category_id]
  );

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "budget_updated" });
  res.status(204).end();
});
