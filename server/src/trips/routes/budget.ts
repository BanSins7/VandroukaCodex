import { Router, type Response } from "express";
import { z } from "zod";
import { query, withTransaction, type DbClient } from "../../db.js";
import type { TripRow } from "../../db/types.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, authorizeTrip } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { loadBudgetSection } from "../sectionLoaders.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { conversionStamp, convertCurrency } from "../../lib/currency.js";
import {
  BudgetAllocationError,
  loadBudgetParticipantsInTx,
  replaceBudgetAllocationsInTx,
  type BudgetAllocationInput,
  type BudgetSplitPolicy,
} from "../budgetAllocations.js";

export const budgetRouter = Router({ mergeParams: true });

const budgetCurrencySchema = z.enum(["BYN", "RUB", "USD", "EUR"]);
const splitPolicySchema = z.enum(["equal", "exact", "percentage", "individual"]);
const allocationSchema = z.object({
  membership_id: z.string().min(1).optional(),
  membershipId: z.string().min(1).optional(),
  amount: z.number().min(0).max(1_000_000).optional(),
  percentage: z.number().min(0).max(100).optional(),
}).refine((value) => Boolean(value.membership_id ?? value.membershipId), {
  message: "membershipId is required",
});

function sendBudgetError(res: Response, error: unknown) {
  if (error instanceof BudgetAllocationError) {
    return res.status(error.status).json({ error: error.message, code: error.code, current: error.current });
  }
  console.error("[budget] mutation failed:", error);
  return res.status(500).json({ error: "Failed to update budget", code: "BUDGET_UPDATE_FAILED" });
}

async function recalculateBudgetCategoriesInTx(client: DbClient, tripId: string): Promise<void> {
  await client.query(
    `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
     SELECT $1, e.category_id, 0, 0
     FROM budget_expenses e
     WHERE e.trip_id = $1
     GROUP BY e.category_id
     ON CONFLICT (trip_id, id) DO NOTHING`,
    [tripId]
  );
  await client.query(
    `UPDATE budget_categories c
     SET spent_amount = COALESCE((
       SELECT SUM(e.amount) FROM budget_expenses e
       WHERE e.trip_id = c.trip_id AND e.category_id = c.id
     ), 0)
     WHERE c.trip_id = $1`,
    [tripId]
  );
}

async function appendBudgetAudit(
  client: DbClient,
  input: {
    tripId: string;
    expenseId: string;
    actorUserId: string;
    eventType: "create" | "update" | "delete" | "linked-sync";
    revision: number;
    snapshot: unknown;
  }
) {
  await client.query(
    `INSERT INTO budget_expense_audit (
       trip_id, expense_id, actor_user_id, event_type, revision, snapshot_json
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [input.tripId, input.expenseId, input.actorUserId, input.eventType, input.revision, JSON.stringify(input.snapshot)]
  );
}

async function membershipIdsFromLegacyUsers(
  client: DbClient,
  tripId: string,
  userIds: string[]
): Promise<string[]> {
  const participants = await loadBudgetParticipantsInTx(client, tripId, true);
  const byUserId = new Map(participants.map((participant) => [participant.userId, participant.membershipId]));
  const requested = [...new Set(userIds)];
  const membershipIds = requested.flatMap((userId) => {
    const membershipId = byUserId.get(userId);
    return membershipId ? [membershipId] : [];
  });
  if (membershipIds.length !== requested.length) {
    throw new BudgetAllocationError(400, "BUDGET_PARTICIPANT_NOT_FOUND", "Expense participant is not an active trip member");
  }
  return membershipIds;
}

function normalizedAllocations(
  allocations: Array<z.infer<typeof allocationSchema>> | undefined
): BudgetAllocationInput[] | undefined {
  return allocations?.map((allocation) => ({
    membershipId: allocation.membership_id ?? allocation.membershipId!,
    amount: allocation.amount,
    percentage: allocation.percentage,
  }));
}

budgetRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const authorization = await authorizeTrip(tripId, req.user!.sub, "budget:read");
  if (!authorization.ok) return res.status(authorization.status).json({ error: authorization.error, code: authorization.code });
  const payload = await loadBudgetSection(tripId, req.user!.sub, authorization.access.trip);
  if (authorization.access.role === "curator") {
    const { currency, total_budget, total_spent, traveler_count, warnings, categories } = payload;
    return res.json({ currency, total_budget, total_spent, traveler_count, warnings, categories, read_only: true });
  }

  // Return only the requesting participant's manual expenses and personal limits.
  // The shared ledger remains intact in storage but is not exposed to other participants.
  const personalRows = await query<{ total_limit: string; category_limits_json: Record<string, number> }>(
    "SELECT total_limit, category_limits_json FROM trip_personal_budgets WHERE trip_id = $1 AND user_id = $2",
    [tripId, req.user!.sub]
  );
  const saved = personalRows[0];
  const ownExpenses = payload.expenses.filter((expense) =>
    expense.paid_by === req.user!.sub && expense.sourceKind === "manual"
  );
  const limits = saved?.category_limits_json ?? {};
  const total = ownExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const ownCategories = payload.categories.map((category) => ({
    ...category,
    limit: Number(limits[category.id] ?? 0),
    spent: ownExpenses.filter((expense) => expense.categoryId === category.id)
      .reduce((sum, expense) => sum + expense.amount, 0),
  }));
  return res.json({
    currency: payload.currency,
    total_budget: Number(saved?.total_limit ?? 0),
    total_spent: total,
    my_total: total,
    traveler_count: 1,
    warnings: [],
    categories: ownCategories,
    balances: [],
    expenses: ownExpenses,
    participant_totals: [],
    view: "member",
    can_edit_shared: false,
  });
});

const personalBudgetSchema = z.object({
  total_budget: z.number().finite().min(0).max(1_000_000),
  categories: z.array(z.object({
    id: z.string().min(1).max(70),
    limit: z.number().finite().min(0).max(1_000_000),
  })).max(30),
});

budgetRouter.patch("/personal", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "budget:write");
  if (!access || access.role === "curator") return res.status(403).json({ error: "Budget access forbidden" });
  const parsed = personalBudgetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid personal budget" });
  const { total_budget, categories } = parsed.data;
  if (new Set(categories.map((category) => category.id)).size !== categories.length) {
    return res.status(400).json({ error: "Duplicate category limits" });
  }
  try {
    await query(
      `INSERT INTO trip_personal_budgets (trip_id, user_id, total_limit, category_limits_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (trip_id, user_id)
       DO UPDATE SET total_limit = EXCLUDED.total_limit,
         category_limits_json = EXCLUDED.category_limits_json, updated_at = NOW()`,
      [tripId, req.user!.sub, total_budget, JSON.stringify(Object.fromEntries(categories.map((category) => [category.id, category.limit])))]
    );
    hub.broadcast(tripId, { type: "budget_updated" });
    return res.json({ ok: true });
  } catch (error) { return sendBudgetError(res, error); }
});

const budgetPatchSchema = z.object({
  total_budget: z.number().min(0).max(100_000_000).optional(),
  totalBudget: z.number().min(0).max(100_000_000).optional(),
  currency: budgetCurrencySchema.optional(),
  categories: z
    .array(
      z.object({
        id: z.string(),
        limit: z.number().min(0).max(100_000_000).optional(),
        spent: z.number().optional(),
      })
    )
    .optional(),
});

budgetRouter.patch("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "budget:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });
  if (access.role !== "organizer") {
    return res.status(403).json({ error: "Only the organizer can edit the shared budget plan", code: "BUDGET_PLAN_FORBIDDEN" });
  }

  const parsed = budgetPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const totalBudget = parsed.data.total_budget ?? parsed.data.totalBudget;
  try {
    const trip = await withTransaction(async (client) => {
      const locked = await client.query<TripRow>("SELECT * FROM trips WHERE id = $1 FOR UPDATE", [tripId]);
      const current = locked.rows[0];
      if (!current) throw new BudgetAllocationError(404, "TRIP_NOT_FOUND", "Trip not found");
      const currentCurrency = current.currency ?? "BYN";
      const nextCurrency = parsed.data.currency ?? currentCurrency;
      if (typeof totalBudget === "number" && convertCurrency(totalBudget, nextCurrency, "BYN") > 1_000_000) {
        throw new BudgetAllocationError(400, "BUDGET_CAP_EXCEEDED", "Budget exceeds 1,000,000 BYN equivalent");
      }

      if (nextCurrency !== currentCurrency) {
        const conversion = conversionStamp();
        const expenses = await client.query<{ id: string; amount: string; currency: string | null }>(
          "SELECT id, amount, currency FROM budget_expenses WHERE trip_id = $1 FOR UPDATE",
          [tripId]
        );
        for (const expense of expenses.rows) {
          const expenseCurrency = expense.currency || currentCurrency;
          const nextAmount = convertCurrency(Number(expense.amount), expenseCurrency, nextCurrency);
          await client.query(
            `UPDATE budget_expenses
             SET amount = $1, currency = $2, conversion_source = $6,
                 conversion_date = $7, updated_by = $3,
                 updated_at = now(), revision = revision + 1
             WHERE id = $4 AND trip_id = $5`,
            [nextAmount, nextCurrency, req.user!.sub, expense.id, tripId, conversion.source, conversion.date]
          );
          const allocations = await client.query<{ participant_user_id: string; amount: string }>(
            "SELECT participant_user_id, amount FROM budget_expense_allocations WHERE expense_id = $1 FOR UPDATE",
            [expense.id]
          );
          const convertedAllocations = allocations.rows.map((allocation) => ({
            ...allocation,
            amount: convertCurrency(Number(allocation.amount), expenseCurrency, nextCurrency),
          }));
          const allocationDifference = Math.round(
            (nextAmount - convertedAllocations.reduce((sum, allocation) => sum + allocation.amount, 0)) * 100
          ) / 100;
          if (convertedAllocations[0] && allocationDifference !== 0) {
            convertedAllocations[0].amount = Math.round(
              (convertedAllocations[0].amount + allocationDifference) * 100
            ) / 100;
          }
          for (const allocation of convertedAllocations) {
            await client.query(
              `UPDATE budget_expense_allocations SET amount = $1, updated_at = now()
               WHERE expense_id = $2 AND participant_user_id = $3`,
              [allocation.amount, expense.id, allocation.participant_user_id]
            );
          }
        }
        // Convert personal caps atomically when the organizer changes currency.
        const personalRows = await client.query<{
          user_id: string; total_limit: string; category_limits_json: Record<string, number>;
        }>(
          "SELECT user_id, total_limit, category_limits_json FROM trip_personal_budgets WHERE trip_id = $1 FOR UPDATE",
          [tripId]
        );
        for (const personal of personalRows.rows) {
          const nextCategories = Object.fromEntries(
            Object.entries(personal.category_limits_json ?? {}).map(([id, limit]) => [
              id, convertCurrency(Number(limit), currentCurrency, nextCurrency),
            ])
          );
          await client.query(
            `UPDATE trip_personal_budgets
             SET total_limit = $1, category_limits_json = $2::jsonb, updated_at = NOW()
             WHERE trip_id = $3 AND user_id = $4`,
            [convertCurrency(Number(personal.total_limit), currentCurrency, nextCurrency),
              JSON.stringify(nextCategories), tripId, personal.user_id]
          );
        }
        if (!parsed.data.categories) {
          const categories = await client.query<{ id: string; limit_amount: string }>(
            "SELECT id, limit_amount FROM budget_categories WHERE trip_id = $1 FOR UPDATE",
            [tripId]
          );
          for (const category of categories.rows) {
            await client.query(
              "UPDATE budget_categories SET limit_amount = $1 WHERE trip_id = $2 AND id = $3",
              [convertCurrency(Number(category.limit_amount), currentCurrency, nextCurrency), tripId, category.id]
            );
          }
        }
      }

      if (typeof totalBudget === "number" || parsed.data.currency) {
        await client.query(
          `UPDATE trips SET total_budget = COALESCE($1, total_budget),
                            currency = COALESCE($2, currency), updated_at = now()
           WHERE id = $3`,
          [typeof totalBudget === "number" ? totalBudget : null, parsed.data.currency ?? null, tripId]
        );
      }
      for (const category of parsed.data.categories ?? []) {
        await client.query(
          `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
           VALUES ($1, $2, $3, 0)
           ON CONFLICT (trip_id, id) DO UPDATE SET limit_amount = EXCLUDED.limit_amount`,
          [tripId, category.id, category.limit ?? 0]
        );
      }
      await recalculateBudgetCategoriesInTx(client, tripId);
      const refreshed = await client.query<TripRow>("SELECT * FROM trips WHERE id = $1", [tripId]);
      return refreshed.rows[0]!;
    });
    hub.broadcast(tripId, { type: "budget_updated" });
    return res.json({ ok: true });
  } catch (error) {
    return sendBudgetError(res, error);
  }
});

const expenseSchema = z.object({
  category_id: z.string().optional(),
  categoryId: z.string().optional(),
  title: z.string().min(1),
  amount: z.number().positive().max(1_000_000),
  currency: budgetCurrencySchema.optional(),
  paid_by: z.string().optional(),
  paidBy: z.string().optional(),
  split_with: z.array(z.string()).optional(),
  splitWith: z.array(z.string()).optional(),
  split_policy: splitPolicySchema.optional(),
  splitPolicy: splitPolicySchema.optional(),
  allocations: z.array(allocationSchema).min(1).max(8).optional(),
});

budgetRouter.post("/expenses", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "budget:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const categoryId = parsed.data.category_id ?? parsed.data.categoryId ?? "other";
  const paidBy = parsed.data.paid_by ?? parsed.data.paidBy ?? req.user!.sub;
  const currency = parsed.data.currency ?? access.trip.currency ?? "BYN";
  if (paidBy !== req.user!.sub) {
    return res.status(403).json({ error: "You may only record your own expenses", code: "BUDGET_PAYER_FORBIDDEN" });
  }
  try {
    const created = await withTransaction(async (client) => {
      const participants = await loadBudgetParticipantsInTx(client, tripId, true);
      if (!participants.some((participant) => participant.userId === paidBy)) {
        throw new BudgetAllocationError(400, "BUDGET_PAYER_INVALID", "Payer is not an active trip member");
      }
      const own = participants.find((person) => person.userId === req.user!.sub);
      if (!own) throw new BudgetAllocationError(403, "BUDGET_OWN_EXPENSE_ONLY", "Not an active member");
      const requested = normalizedAllocations(parsed.data.allocations);
      const legacyUsers = parsed.data.split_with ?? parsed.data.splitWith;
      if ((requested && requested.some((entry) => entry.membershipId !== own.membershipId))
        || (legacyUsers && legacyUsers.some((id) => id !== req.user!.sub))
        || (parsed.data.split_policy && parsed.data.split_policy !== "individual")
        || (parsed.data.splitPolicy && parsed.data.splitPolicy !== "individual")) {
        throw new BudgetAllocationError(403, "BUDGET_OWN_EXPENSE_ONLY", "Expenses cannot be assigned to someone else");
      }
      const allocationInput = undefined;
      const membershipIds = [own.membershipId];
      const splitPolicy: BudgetSplitPolicy = "individual";
      const id = uuid();
      const conversion = conversionStamp();
      await client.query(
        `INSERT INTO budget_expenses (
           id, trip_id, category_id, title, amount, currency, paid_by,
           estimated, source, source_kind, split_policy, normalized_amount_byn,
           conversion_source, conversion_date, created_by, updated_by, revision
         ) VALUES ($1, $2, $3, $4, $5, $6, $7,
                   false, 'manual', 'manual', $8, $9, $11, $12, $10, $10, 1)`,
        [
          id,
          tripId,
          categoryId,
          parsed.data.title.trim(),
          parsed.data.amount,
          currency,
          paidBy,
          splitPolicy,
          convertCurrency(parsed.data.amount, currency, "BYN"),
          req.user!.sub,
          conversion.source,
          conversion.date,
        ]
      );
      const allocations = await replaceBudgetAllocationsInTx(client, {
        tripId,
        expenseId: id,
        amount: parsed.data.amount,
        splitPolicy,
        membershipIds,
        allocations: allocationInput,
      });
      await client.query(
        "UPDATE budget_expenses SET split_with = $1 WHERE id = $2 AND trip_id = $3",
        [allocations.map((allocation) => allocation.userId), id, tripId]
      );
      await recalculateBudgetCategoriesInTx(client, tripId);
      const row = { id, revision: 1, allocations };
      await appendBudgetAudit(client, {
        tripId,
        expenseId: id,
        actorUserId: req.user!.sub,
        eventType: "create",
        revision: 1,
        snapshot: row,
      });
      return row;
    });
    await touchTrip(tripId);
    hub.broadcast(tripId, { type: "budget_updated" });
    return res.status(201).json(created);
  } catch (error) {
    return sendBudgetError(res, error);
  }
});

const expensePatchSchema = z.object({
  revision: z.number().int().positive().optional(),
  title: z.string().min(1).optional(),
  amount: z.number().positive().max(1_000_000).optional(),
  currency: budgetCurrencySchema.optional(),
  category_id: z.string().optional(),
  categoryId: z.string().optional(),
  paid_by: z.string().optional(),
  paidBy: z.string().optional(),
  split_with: z.array(z.string()).optional(),
  splitWith: z.array(z.string()).optional(),
  split_policy: splitPolicySchema.optional(),
  splitPolicy: splitPolicySchema.optional(),
  allocations: z.array(allocationSchema).min(1).max(8).optional(),
  estimated: z.boolean().optional(),
  settled: z.boolean().optional(),
});

budgetRouter.patch("/expenses/:expenseId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "budget:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = expensePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  try {
    const updated = await withTransaction(async (client) => {
      const existingResult = await client.query<{
        id: string;
        category_id: string;
        title: string;
        amount: string;
        currency: string;
        paid_by: string;
        created_by: string | null;
        source_kind: string;
        split_policy: BudgetSplitPolicy;
        estimated: boolean;
        settled: boolean;
        revision: number;
      }>(
        `SELECT id, category_id, title, amount, currency, paid_by::text,
                created_by::text, source_kind, split_policy, estimated, settled, revision
         FROM budget_expenses WHERE id = $1 AND trip_id = $2 FOR UPDATE`,
        [req.params.expenseId, tripId]
      );
      const existing = existingResult.rows[0];
      if (!existing) throw new BudgetAllocationError(404, "BUDGET_EXPENSE_NOT_FOUND", "Expense not found");
      if (parsed.data.revision !== undefined && existing.revision !== parsed.data.revision) {
        throw new BudgetAllocationError(409, "BUDGET_REVISION_CONFLICT", "Expense changed", existing);
      }
      if (
        (existing.source_kind !== "manual" || existing.created_by !== req.user!.sub || existing.paid_by !== req.user!.sub)
      ) {
        throw new BudgetAllocationError(403, "BUDGET_EXPENSE_FORBIDDEN", "Members can edit only their own manual expenses");
      }

      const paidBy = parsed.data.paid_by ?? parsed.data.paidBy ?? existing.paid_by;
      if (paidBy !== req.user!.sub) {
        throw new BudgetAllocationError(403, "BUDGET_PAYER_FORBIDDEN", "You cannot assign another payer");
      }
      const participants = await loadBudgetParticipantsInTx(client, tripId, true);
      if (!participants.some((participant) => participant.userId === paidBy)) {
        throw new BudgetAllocationError(400, "BUDGET_PAYER_INVALID", "Payer is not an active trip member");
      }

      const amount = parsed.data.amount ?? Number(existing.amount);
      const currency = parsed.data.currency ?? existing.currency;
      const own = participants.find((person) => person.userId === req.user!.sub);
      if (!own) throw new BudgetAllocationError(403, "BUDGET_OWN_EXPENSE_ONLY", "Not an active member");
      const requested = normalizedAllocations(parsed.data.allocations);
      const legacyUsers = parsed.data.split_with ?? parsed.data.splitWith;
      if ((requested && requested.some((entry) => entry.membershipId !== own.membershipId))
        || (legacyUsers && legacyUsers.some((id) => id !== req.user!.sub))
        || (parsed.data.split_policy && parsed.data.split_policy !== "individual")
        || (parsed.data.splitPolicy && parsed.data.splitPolicy !== "individual")) {
        throw new BudgetAllocationError(403, "BUDGET_OWN_EXPENSE_ONLY", "Expenses cannot be split with other members");
      }
      const splitPolicy: BudgetSplitPolicy = "individual";
      const allocationInput = undefined;
      const membershipIds = [own.membershipId];
      const conversion = conversionStamp();
      const setClauses = [
        "title = $1",
        "amount = $2",
        "currency = $3",
        "category_id = $4",
        "paid_by = $5",
        "estimated = $6",
        "settled = $7",
        "split_policy = $8",
        "normalized_amount_byn = $9",
        "conversion_source = $14",
        "conversion_date = $15",
        "updated_by = $10",
        "updated_at = now()",
        "revision = revision + 1",
      ];
      const result = await client.query<{ revision: number }>(
        `UPDATE budget_expenses SET ${setClauses.join(", ")}
         WHERE id = $11 AND trip_id = $12 AND revision = $13
         RETURNING revision`,
        [
          parsed.data.title?.trim() ?? existing.title,
          amount,
          currency,
          parsed.data.category_id ?? parsed.data.categoryId ?? existing.category_id,
          paidBy,
          parsed.data.estimated ?? existing.estimated,
          parsed.data.settled ?? existing.settled,
          splitPolicy,
          convertCurrency(amount, currency, "BYN"),
          req.user!.sub,
          existing.id,
          tripId,
          existing.revision,
          conversion.source,
          conversion.date,
        ]
      );
      if (!result.rows[0]) {
        throw new BudgetAllocationError(409, "BUDGET_REVISION_CONFLICT", "Expense changed", existing);
      }
      // Reassign to the authenticated owner on every update, including legacy split rows.
      const allocations = await replaceBudgetAllocationsInTx(client, {
        tripId,
        expenseId: existing.id,
        amount,
        splitPolicy,
        membershipIds,
        allocations: allocationInput,
      });
      const allocationChanged = true;
      if (allocationChanged) {
        await client.query("UPDATE budget_expenses SET split_with = $1 WHERE id = $2", [
          allocations.map((allocation) => "userId" in allocation ? allocation.userId : null).filter(Boolean),
          existing.id,
        ]);
      }
      await recalculateBudgetCategoriesInTx(client, tripId);
      const snapshot = { id: existing.id, revision: result.rows[0].revision, allocations };
      await appendBudgetAudit(client, {
        tripId,
        expenseId: existing.id,
        actorUserId: req.user!.sub,
        eventType: "update",
        revision: result.rows[0].revision,
        snapshot,
      });
      return snapshot;
    });
    await touchTrip(tripId);
    hub.broadcast(tripId, { type: "budget_updated" });
    return res.json(updated);
  } catch (error) {
    return sendBudgetError(res, error);
  }
});

budgetRouter.delete("/expenses/:expenseId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "budget:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const rawRevision = req.query.revision ?? req.body?.revision;
  const revision = rawRevision === undefined ? undefined : Number(rawRevision);
  if (revision !== undefined && (!Number.isInteger(revision) || revision < 1)) {
    return res.status(400).json({ error: "revision must be a positive integer", code: "BUDGET_REVISION_INVALID" });
  }
  try {
    await withTransaction(async (client) => {
      const rows = await client.query<{
        id: string;
        paid_by: string;
        created_by: string | null;
        source_kind: string;
        revision: number;
      }>(
        `SELECT id, paid_by::text, created_by::text, source_kind, revision
         FROM budget_expenses WHERE id = $1 AND trip_id = $2 FOR UPDATE`,
        [req.params.expenseId, tripId]
      );
      const existing = rows.rows[0];
      if (!existing) throw new BudgetAllocationError(404, "BUDGET_EXPENSE_NOT_FOUND", "Expense not found");
      if (revision !== undefined && existing.revision !== revision) {
        throw new BudgetAllocationError(409, "BUDGET_REVISION_CONFLICT", "Expense changed", existing);
      }
      if (
        (existing.source_kind !== "manual" || existing.created_by !== req.user!.sub || existing.paid_by !== req.user!.sub)
      ) {
        throw new BudgetAllocationError(403, "BUDGET_EXPENSE_FORBIDDEN", "Members can delete only their own manual expenses");
      }
      await appendBudgetAudit(client, {
        tripId,
        expenseId: existing.id,
        actorUserId: req.user!.sub,
        eventType: "delete",
        revision: existing.revision,
        snapshot: existing,
      });
      await client.query("DELETE FROM budget_expenses WHERE id = $1 AND trip_id = $2", [existing.id, tripId]);
      await recalculateBudgetCategoriesInTx(client, tripId);
    });
    await touchTrip(tripId);
    hub.broadcast(tripId, { type: "budget_updated" });
    return res.status(204).end();
  } catch (error) {
    return sendBudgetError(res, error);
  }
});
