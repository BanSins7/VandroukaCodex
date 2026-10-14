import crypto from "node:crypto";
import { query, queryOne, withTransaction, type DbClient } from "../db.js";
import { getTripAccess } from "../trips/access.js";
import {
  annualBillingEnabled,
  billingProviderMode,
  getBillingPlan,
  listBillingPlans,
  mockPaymentsAllowed,
  realBillingReady,
  webpayAdapterEnabled,
  webpayConfigured,
  type BillingPaymentMethod,
  type BillingPeriod,
  type BillingTier,
} from "./plans.js";

export type BillingMode = "unselected" | "organizer" | "individual";
export type PaymentStatus = "pending" | "processing" | "paid" | "failed" | "cancelled" | "refunded";
export type BillingTargetKind = "user" | "trip";

export type PaymentRecord = {
  id: string;
  user_id: string | null;
  payer_user_ref: string;
  trip_id: string | null;
  target_kind: BillingTargetKind;
  plan_tier: BillingTier;
  billing_period: BillingPeriod;
  payment_method: BillingPaymentMethod;
  provider: "mock" | "webpay";
  provider_payment_id: string | null;
  idempotency_key: string;
  amount_minor: string | number;
  currency: "BYN";
  status: PaymentStatus;
  metadata_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
  refunded_at: string | null;
};

type SubscriptionRow = {
  id: string;
  subject_kind: BillingTargetKind;
  user_id: string | null;
  trip_id: string | null;
  tier: BillingTier;
  status: "active" | "cancelled" | "expired";
  current_period_start: string;
  current_period_end: string;
  source_payment_id: string | null;
  auto_renew: boolean;
  created_at: string;
  updated_at: string;
};

type TripBillingRow = {
  id: string;
  owner_id: string;
  billing_mode: BillingMode;
};

export type EffectiveBillingAccess = {
  tier: "FREE" | BillingTier;
  source: "free" | "user" | "trip" | "tester" | "staff";
  billingMode: BillingMode | null;
  paymentRequired: boolean;
  groupCovered: boolean;
  subscription: ReturnType<typeof mapSubscription> | null;
  tester: boolean;
  isOrganizer: boolean;
};

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function mapPayment(row: PaymentRecord) {
  return {
    id: row.id,
    userId: row.user_id,
    tripId: row.trip_id,
    targetKind: row.target_kind,
    tier: row.plan_tier,
    period: row.billing_period,
    paymentMethod: row.payment_method,
    provider: row.provider,
    providerPaymentId: row.provider_payment_id,
    amountMinor: Number(row.amount_minor),
    amount: Number(row.amount_minor) / 100,
    currency: row.currency,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    paidAt: toIso(row.paid_at),
    refundedAt: toIso(row.refunded_at),
    contextTripId: typeof row.metadata_json?.contextTripId === "string" ? row.metadata_json.contextTripId : row.trip_id,
  };
}

function mapSubscription(row: SubscriptionRow) {
  return {
    id: row.id,
    subjectKind: row.subject_kind,
    userId: row.user_id,
    tripId: row.trip_id,
    tier: row.tier,
    status: row.status,
    startDate: toIso(row.current_period_start),
    endDate: toIso(row.current_period_end),
    sourcePaymentId: row.source_payment_id,
    autoRenew: row.auto_renew,
  };
}

function periodEnd(start: Date, period: BillingPeriod): Date {
  // Add calendar months without JS date overflow (Jan 31 -> Mar 3).
  const months = period === "annual" ? 12 : 1;
  const end = new Date(start.getTime());
  const originalDay = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(originalDay, lastDay));
  return end;
}

function secureEquals(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

async function loadQaPaidOverride(userId: string): Promise<boolean> {
  const row = await queryOne<{ qa_paid_override: boolean }>(
    "SELECT qa_paid_override FROM users WHERE id = $1",
    [userId],
  );
  return Boolean(row?.qa_paid_override);
}

export async function setQaPaidOverride(userId: string, enabled: boolean) {
  const row = await queryOne<{ id: string }>(
    `UPDATE users
     SET qa_paid_override = $2, updated_at = now()
     WHERE id = $1
     RETURNING id::text`,
    [userId, enabled],
  );
  if (!row) throw Object.assign(new Error("User not found"), { status: 404, code: "USER_NOT_FOUND" });
  return getBillingMe(userId);
}

async function loadActiveSubscription(subjectKind: BillingTargetKind, subjectId: string): Promise<SubscriptionRow | undefined> {
  const column = subjectKind === "user" ? "user_id" : "trip_id";
  const row = await queryOne<SubscriptionRow>(
    `SELECT id, subject_kind, user_id::text, trip_id::text, tier, status,
            current_period_start, current_period_end, source_payment_id,
            auto_renew, created_at, updated_at
     FROM billing_subscriptions
     WHERE subject_kind = $1 AND ${column} = $2 AND status = 'active'
     LIMIT 1`,
    [subjectKind, subjectId]
  );
  if (!row) return undefined;
  if (new Date(row.current_period_end).getTime() <= Date.now()) {
    await query(
      "UPDATE billing_subscriptions SET status = 'expired', updated_at = now() WHERE id = $1 AND status = 'active'",
      [row.id]
    );
    return undefined;
  }
  return row;
}

export async function isBillingTester(userId: string): Promise<boolean> {
  const explicit = await queryOne<{ can_override: boolean }>(
    `SELECT can_override
     FROM billing_tester_privileges
     WHERE user_id = $1 AND can_override = true
       AND (expires_at IS NULL OR expires_at > now())`,
    [userId]
  );
  if (explicit?.can_override) return true;

  const allowlist = (process.env.BILLING_TESTER_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (allowlist.length === 0) return false;
  const user = await queryOne<{ email: string }>("SELECT email FROM users WHERE id = $1", [userId]);
  return Boolean(user?.email && allowlist.includes(user.email.toLowerCase()));
}

export async function getBillingMe(userId: string) {
  const [subscription, tester, qaPaidOverride, payments] = await Promise.all([
    loadActiveSubscription("user", userId),
    isBillingTester(userId),
    loadQaPaidOverride(userId),
    query<PaymentRecord>(
      `SELECT id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
              payment_method, provider, provider_payment_id, idempotency_key,
              amount_minor, currency, status, metadata_json, created_at, updated_at,
              paid_at, refunded_at
       FROM billing_payments
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    ),
  ]);

  return {
    subscription: subscription ? mapSubscription(subscription) : null,
    tier: qaPaidOverride ? "PAID" as const : subscription?.tier ?? "FREE" as const,
    qaPaidOverride,
    tester,
    payments: payments.map(mapPayment),
    provider: {
      mode: billingProviderMode(),
      mockAvailable: mockPaymentsAllowed(),
      webpayReady: realBillingReady(),
      webpayCredentialsConfigured: webpayConfigured(),
      webpayAdapterEnabled: webpayAdapterEnabled(),
      annualEnabled: annualBillingEnabled(),
      localPaidShortcutAvailable: localPaidShortcutAvailable(),
    },
    plans: listBillingPlans().map((plan) => ({
      ...plan,
      amount: plan.amountMinor / 100,
    })),
  };
}

export async function getEffectiveBillingAccess(userId: string, tripId?: string | null): Promise<EffectiveBillingAccess> {
  const [tester, userSubscription, qaPaidOverride] = await Promise.all([
    isBillingTester(userId),
    loadActiveSubscription("user", userId),
    loadQaPaidOverride(userId),
  ]);
  const effectiveUserTier = qaPaidOverride ? "PAID" as const : userSubscription?.tier;

  if (!tripId) {
    return {
      tier: effectiveUserTier ?? "FREE",
      source: effectiveUserTier ? "user" : "free",
      billingMode: null,
      paymentRequired: !effectiveUserTier,
      groupCovered: false,
      subscription: userSubscription ? mapSubscription(userSubscription) : null,
      tester,
      isOrganizer: false,
    };
  }

  // Billing information for a trip is private: knowing a trip UUID is not enough.
  const tripAccess = await getTripAccess(tripId, userId);
  if (!tripAccess) {
    throw Object.assign(new Error("Trip not found"), { status: 404, code: "TRIP_NOT_FOUND" });
  }
  const trip = tripAccess.trip as typeof tripAccess.trip & { billing_mode?: BillingMode };
  const billingMode = (trip.billing_mode ?? "individual") as BillingMode;
  const isOrganizer = tripAccess.role === "organizer";

  // Curators are platform staff and do not go through participant billing.
  if (tripAccess.role === "curator") {
    return {
      tier: "ESCORT",
      source: "staff",
      billingMode,
      paymentRequired: false,
      groupCovered: true,
      subscription: null,
      tester,
      isOrganizer: false,
    };
  }


  // Temporary QA plan override is deliberately account-wide: once enabled from
  // Settings > Tariffs it unlocks paid features in every trip the user can access,
  // including organizer-paid groups. It never creates a real payment/subscription.
  if (qaPaidOverride) {
    return {
      tier: "PAID",
      source: "user",
      billingMode,
      paymentRequired: false,
      groupCovered: billingMode === "organizer",
      subscription: userSubscription ? mapSubscription(userSubscription) : null,
      tester,
      isOrganizer,
    };
  }

  // A personal paid subscription is account-wide. It unlocks paid features in
  // every trip the user can access, regardless of the organizer's billing mode.
  if (userSubscription) {
    return {
      tier: userSubscription.tier,
      source: "user",
      billingMode,
      paymentRequired: false,
      groupCovered: billingMode === "organizer",
      subscription: mapSubscription(userSubscription),
      tester,
      isOrganizer,
    };
  }

  if (billingMode === "organizer") {
    const tripSubscription = await loadActiveSubscription("trip", tripId);
    if (tripSubscription) {
      return {
        tier: tripSubscription.tier,
        source: "trip",
        billingMode,
        paymentRequired: false,
        groupCovered: true,
        subscription: mapSubscription(tripSubscription),
        tester,
        isOrganizer,
      };
    }

    // No personal paid access is active, so a free participant still waits for
    // the organizer payment when this group uses organizer billing.
    return {
      tier: "FREE",
      source: "free",
      billingMode,
      paymentRequired: false,
      groupCovered: false,
      subscription: null,
      tester,
      isOrganizer,
    };
  }

  return {
    tier: "FREE",
    source: "free",
    billingMode,
    paymentRequired: false,
    groupCovered: false,
    subscription: null,
    tester,
    isOrganizer,
  };
}

export async function setTripBillingMode(tripId: string, actorUserId: string, mode: Exclude<BillingMode, "unselected">): Promise<BillingMode> {
  const trip = await queryOne<TripBillingRow>(
    "SELECT id::text, owner_id::text, billing_mode FROM trips WHERE id = $1",
    [tripId]
  );
  if (!trip) throw Object.assign(new Error("Trip not found"), { status: 404, code: "TRIP_NOT_FOUND" });
  if (trip.owner_id !== actorUserId) {
    throw Object.assign(new Error("Only the organizer can choose the group billing mode"), { status: 403, code: "BILLING_MODE_FORBIDDEN" });
  }

  const [activeTripSubscription, openOrganizerPayment] = await Promise.all([
    loadActiveSubscription("trip", tripId),
    queryOne<{ id: string }>(
      `SELECT id FROM billing_payments
       WHERE trip_id = $1 AND target_kind = 'trip' AND status IN ('pending', 'processing')
       ORDER BY created_at DESC LIMIT 1`,
      [tripId]
    ),
  ]);
  if (mode !== "organizer" && (activeTripSubscription || openOrganizerPayment)) {
    throw Object.assign(new Error("Organizer payment is active or waiting for confirmation"), {
      status: 409,
      code: activeTripSubscription ? "GROUP_SUBSCRIPTION_ACTIVE" : "GROUP_PAYMENT_PENDING",
    });
  }

  await query("UPDATE trips SET billing_mode = $1, updated_at = now() WHERE id = $2", [mode, tripId]);
  await query(
    `INSERT INTO billing_audit_log (actor_user_id, action, target_kind, target_ref, details_json)
     VALUES ($1, 'trip.billing_mode.changed', 'trip', $2, $3::jsonb)`,
    [actorUserId, tripId, JSON.stringify({ from: trip.billing_mode, to: mode })]
  );
  return mode;
}

export async function createCheckout(input: {
  userId: string;
  tier: BillingTier;
  period: BillingPeriod;
  paymentMethod: BillingPaymentMethod;
  targetKind: BillingTargetKind;
  tripId?: string | null;
  idempotencyKey: string;
}) {
  const plan = getBillingPlan(input.tier, input.period);
  const provider = billingProviderMode();
  const production = process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";

  if (input.period === "annual" && !annualBillingEnabled()) {
    throw Object.assign(new Error("Annual billing is temporarily unavailable"), {
      status: 409,
      code: "BILLING_PERIOD_UNAVAILABLE",
    });
  }

  if (provider === "webpay") {
    if (!webpayConfigured()) {
      throw Object.assign(new Error("WebPay merchant credentials are not configured yet"), { status: 503, code: "WEBPAY_NOT_CONFIGURED" });
    }
    if (!webpayAdapterEnabled()) {
      throw Object.assign(new Error("WebPay adapter awaits the official merchant integration contract"), { status: 503, code: "WEBPAY_ADAPTER_PENDING" });
    }
    if (!realBillingReady()) {
      throw Object.assign(new Error("WebPay checkout prices are not fully configured"), { status: 503, code: "WEBPAY_PRICES_NOT_CONFIGURED" });
    }
    // Safety guard: setting WEBPAY_ADAPTER_ENABLED alone must never create a fake checkout.
    // Replace this branch only when the official WebPay request/signature contract is implemented.
    throw Object.assign(new Error("WebPay checkout adapter implementation is pending"), { status: 503, code: "WEBPAY_ADAPTER_PENDING" });
  }
  if (!mockPaymentsAllowed()) {
    throw Object.assign(new Error("Mock payments are disabled"), { status: 503, code: "MOCK_PAYMENTS_DISABLED" });
  }
  if (production) {
    throw Object.assign(new Error("Mock checkout is not allowed in production"), { status: 503, code: "MOCK_PAYMENTS_PRODUCTION_BLOCKED" });
  }

  if (input.targetKind === "trip") {
    if (!input.tripId) {
      throw Object.assign(new Error("tripId is required for a group payment"), { status: 400, code: "TRIP_ID_REQUIRED" });
    }
    const trip = await queryOne<TripBillingRow>(
      "SELECT id::text, owner_id::text, billing_mode FROM trips WHERE id = $1",
      [input.tripId]
    );
    if (!trip) throw Object.assign(new Error("Trip not found"), { status: 404, code: "TRIP_NOT_FOUND" });
    if (trip.owner_id !== input.userId) {
      throw Object.assign(new Error("Only the organizer can pay for the whole group"), { status: 403, code: "GROUP_PAYMENT_FORBIDDEN" });
    }
    if (trip.billing_mode !== "organizer") {
      throw Object.assign(new Error("Choose organizer-paid mode before paying for the whole group"), {
        status: 409,
        code: "GROUP_BILLING_MODE_REQUIRED",
      });
    }
  }

  if (input.targetKind === "user" && input.tripId) {
    const access = await getTripAccess(input.tripId, input.userId);
    if (!access || access.role === "curator") {
      throw Object.assign(new Error("Trip not found"), { status: 404, code: "TRIP_NOT_FOUND" });
    }
    const billingMode = access.trip.billing_mode ?? "individual";
    if (billingMode === "organizer") {
      throw Object.assign(new Error("This group is paid by its organizer"), {
        status: 409,
        code: "GROUP_ORGANIZER_PAYMENT_REQUIRED",
      });
    }
  }

  const existing = await queryOne<PaymentRecord>(
    `SELECT id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
            payment_method, provider, provider_payment_id, idempotency_key,
            amount_minor, currency, status, metadata_json, created_at, updated_at,
            paid_at, refunded_at
     FROM billing_payments
     WHERE idempotency_key = $1`,
    [input.idempotencyKey]
  );
  if (existing) {
    const sameRequest = existing.user_id === input.userId
      && existing.plan_tier === input.tier
      && existing.billing_period === input.period
      && existing.payment_method === input.paymentMethod
      && existing.target_kind === input.targetKind
      && (existing.trip_id ?? null) === (input.targetKind === "trip" ? input.tripId ?? null : null)
      && (typeof existing.metadata_json?.contextTripId === "string" ? existing.metadata_json.contextTripId : null) === (input.tripId ?? null);
    if (!sameRequest) {
      throw Object.assign(new Error("Idempotency key already used for another checkout"), { status: 409, code: "IDEMPOTENCY_KEY_CONFLICT" });
    }
    return { payment: mapPayment(existing), mock: existing.provider === "mock" };
  }

  if (plan.placeholderPrice && production) {
    throw Object.assign(new Error("Production BYN tariff prices are not configured"), { status: 503, code: "BILLING_PRICE_NOT_CONFIGURED" });
  }

  const id = `pay_${crypto.randomUUID()}`;
  const providerPaymentId = `mock_${crypto.randomUUID()}`;
  return withTransaction(async (client) => {
    const inserted = await client.query<PaymentRecord>(
      `INSERT INTO billing_payments (
         id, user_id, payer_user_ref, trip_id, target_kind, plan_tier, billing_period,
         payment_method, provider, provider_payment_id, idempotency_key,
         amount_minor, currency, status, metadata_json
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'mock', $9, $10, $11, 'BYN', 'pending', $12::jsonb)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
                 payment_method, provider, provider_payment_id, idempotency_key,
                 amount_minor, currency, status, metadata_json, created_at, updated_at,
                 paid_at, refunded_at`,
      [
        id,
        input.userId,
        input.userId,
        input.targetKind === "trip" ? input.tripId : null,
        input.targetKind,
        input.tier,
        input.period,
        input.paymentMethod,
        providerPaymentId,
        input.idempotencyKey,
        plan.amountMinor,
        JSON.stringify({ placeholderPrice: plan.placeholderPrice, contextTripId: input.tripId ?? null }),
      ]
    );

    let payment = inserted.rows[0];
    if (!payment) {
      const raced = await client.query<PaymentRecord>(
        `SELECT id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
                payment_method, provider, provider_payment_id, idempotency_key,
                amount_minor, currency, status, metadata_json, created_at, updated_at,
                paid_at, refunded_at
         FROM billing_payments WHERE idempotency_key = $1 FOR UPDATE`,
        [input.idempotencyKey]
      );
      payment = raced.rows[0];
      const sameRequest = payment
        && payment.user_id === input.userId
        && payment.plan_tier === input.tier
        && payment.billing_period === input.period
        && payment.payment_method === input.paymentMethod
        && payment.target_kind === input.targetKind
        && (payment.trip_id ?? null) === (input.targetKind === "trip" ? input.tripId ?? null : null)
        && (typeof payment.metadata_json?.contextTripId === "string" ? payment.metadata_json.contextTripId : null) === (input.tripId ?? null);
      if (!sameRequest) {
        throw Object.assign(new Error("Idempotency key already used for another checkout"), { status: 409, code: "IDEMPOTENCY_KEY_CONFLICT" });
      }
      return { payment: mapPayment(payment!), mock: payment!.provider === "mock" };
    }

    await client.query(
      `INSERT INTO billing_payment_events (payment_id, provider_event_id, event_type, payload_json)
       VALUES ($1, $2, 'checkout.created', $3::jsonb)
       ON CONFLICT DO NOTHING`,
      [payment.id, `checkout:${payment.id}`, JSON.stringify({ provider: "mock", method: input.paymentMethod })]
    );
    return { payment: mapPayment(payment), mock: true };
  });
}

async function activateSubscriptionTx(client: DbClient, payment: PaymentRecord): Promise<void> {
  const now = new Date();
  const subjectKind = payment.target_kind;
  if (subjectKind === "user" && !payment.user_id) {
    throw Object.assign(new Error("Payment owner no longer exists"), { status: 409, code: "PAYMENT_OWNER_MISSING" });
  }
  if (subjectKind === "trip" && !payment.trip_id) {
    throw Object.assign(new Error("Payment trip no longer exists"), { status: 409, code: "PAYMENT_TARGET_MISSING" });
  }
  const subjectId = subjectKind === "user" ? payment.user_id! : payment.trip_id!;
  const subjectColumn = subjectKind === "user" ? "user_id" : "trip_id";

  // Serialize subscription activation per subject so two successful callbacks cannot
  // race into two active subscriptions.
  if (subjectKind === "user") {
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [subjectId]);
  } else {
    await client.query("SELECT id FROM trips WHERE id = $1 FOR UPDATE", [subjectId]);
  }

  const activeResult = await client.query<SubscriptionRow>(
    `SELECT id, subject_kind, user_id::text, trip_id::text, tier, status,
            current_period_start, current_period_end, source_payment_id,
            auto_renew, created_at, updated_at
     FROM billing_subscriptions
     WHERE subject_kind = $1 AND ${subjectColumn} = $2 AND status = 'active'
     FOR UPDATE`,
    [subjectKind, subjectId]
  );
  const active = activeResult.rows[0];
  const base = active && new Date(active.current_period_end).getTime() > now.getTime()
    ? new Date(active.current_period_end)
    : now;
  const end = periodEnd(base, payment.billing_period);

  if (active) {
    await client.query(
      `UPDATE billing_subscriptions
       SET tier = $1,
           current_period_start = CASE WHEN current_period_end > now() THEN current_period_start ELSE $2 END,
           current_period_end = $3,
           source_payment_id = $4,
           status = 'active',
           cancelled_at = NULL,
           auto_renew = false,
           updated_at = now()
       WHERE id = $5`,
      [payment.plan_tier, now.toISOString(), end.toISOString(), payment.id, active.id]
    );
  } else {
    await client.query(
      `INSERT INTO billing_subscriptions (
         id, subject_kind, user_id, trip_id, tier, status,
         current_period_start, current_period_end, source_payment_id, auto_renew
       ) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7, $8, false)`,
      [
        `sub_${crypto.randomUUID()}`,
        subjectKind,
        subjectKind === "user" ? payment.user_id : null,
        subjectKind === "trip" ? payment.trip_id : null,
        payment.plan_tier,
        now.toISOString(),
        end.toISOString(),
        payment.id,
      ]
    );
  }

  if (payment.target_kind === "trip" && payment.trip_id) {
    await client.query("UPDATE trips SET billing_mode = 'organizer', updated_at = now() WHERE id = $1", [payment.trip_id]);
  }
}

export async function resolveMockPayment(userId: string, paymentId: string, outcome: "paid" | "failed" | "cancelled") {
  if (!mockPaymentsAllowed()) {
    throw Object.assign(new Error("Mock payments are disabled"), { status: 404, code: "MOCK_PAYMENTS_DISABLED" });
  }

  return withTransaction(async (client) => {
    const result = await client.query<PaymentRecord>(
      `SELECT id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
              payment_method, provider, provider_payment_id, idempotency_key,
              amount_minor, currency, status, metadata_json, created_at, updated_at,
              paid_at, refunded_at
       FROM billing_payments WHERE id = $1 FOR UPDATE`,
      [paymentId]
    );
    const payment = result.rows[0];
    if (!payment) throw Object.assign(new Error("Payment not found"), { status: 404, code: "PAYMENT_NOT_FOUND" });
    if (payment.provider !== "mock") throw Object.assign(new Error("Not a mock payment"), { status: 409, code: "PAYMENT_PROVIDER_MISMATCH" });
    if (payment.user_id !== userId) {
      throw Object.assign(new Error("Payment does not belong to this account"), { status: 403, code: "PAYMENT_FORBIDDEN" });
    }

    if (payment.status === "paid") return mapPayment(payment);
    if (["failed", "cancelled", "refunded"].includes(payment.status)) {
      if (payment.status === outcome) return mapPayment(payment);
      throw Object.assign(new Error("Payment is already finalized"), { status: 409, code: "PAYMENT_ALREADY_FINALIZED" });
    }

    const updated = await client.query<PaymentRecord>(
      `UPDATE billing_payments
       SET status = $1,
           paid_at = CASE WHEN $1 = 'paid' THEN now() ELSE paid_at END,
           updated_at = now()
       WHERE id = $2
       RETURNING id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
                 payment_method, provider, provider_payment_id, idempotency_key,
                 amount_minor, currency, status, metadata_json, created_at, updated_at,
                 paid_at, refunded_at`,
      [outcome, payment.id]
    );
    const row = updated.rows[0]!;
    await client.query(
      `INSERT INTO billing_payment_events (payment_id, provider_event_id, event_type, payload_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT DO NOTHING`,
      [payment.id, `mock:${payment.id}:${outcome}`, `mock.${outcome}`, JSON.stringify({ actorUserId: userId })]
    );
    if (outcome === "paid") await activateSubscriptionTx(client, row);
    return mapPayment(row);
  });
}

export async function getPaymentForUser(userId: string, paymentId: string) {
  const payment = await queryOne<PaymentRecord>(
    `SELECT id, user_id::text, payer_user_ref, trip_id::text, target_kind, plan_tier, billing_period,
            payment_method, provider, provider_payment_id, idempotency_key,
            amount_minor, currency, status, metadata_json, created_at, updated_at,
            paid_at, refunded_at
     FROM billing_payments WHERE id = $1`,
    [paymentId]
  );
  if (!payment || payment.user_id !== userId) return null;
  return mapPayment(payment);
}

export function localPaidShortcutAvailable(): boolean {
  // Never grant paid access from a development shortcut in any production runtime.
  if (process.env.APP_ENV?.trim().toLowerCase() === "production" || process.env.NODE_ENV === "production") return false;
  const appEnv = (process.env.APP_ENV ?? "").trim().toLowerCase();
  const localRuntimeHints = [
    process.env.FRONTEND_URL,
    process.env.PUBLIC_APP_URL,
    process.env.CORS_ORIGIN,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  // Production-mode code is intentionally tested against .env.local on localhost.
  // In that setup NODE_ENV can be "production", so localhost URLs are the
  // reliable signal that the acceptance shortcut may be exposed.
  if (/(?:localhost|127\.0\.0\.1)(?::\d+)?/.test(localRuntimeHints)) return true;
  if (appEnv === "production") return false;
  if (appEnv === "local" || appEnv === "development" || appEnv === "test") return true;
  return process.env.NODE_ENV !== "production";
}

export async function grantLocalPaidSubscription(userId: string, days = 30) {
  if (!localPaidShortcutAvailable()) {
    throw Object.assign(new Error("Local paid shortcut is unavailable"), {
      status: 404,
      code: "LOCAL_PAID_SHORTCUT_UNAVAILABLE",
    });
  }

  const now = new Date();
  const end = new Date(now.getTime() + days * 86_400_000);

  await withTransaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM billing_subscriptions
       WHERE subject_kind = 'user' AND user_id = $1 AND status = 'active'
       FOR UPDATE`,
      [userId]
    );

    if (existing.rows[0]) {
      await client.query(
        `UPDATE billing_subscriptions
         SET tier = 'PAID', current_period_start = $1, current_period_end = $2,
             source_payment_id = NULL, status = 'active', cancelled_at = NULL,
             auto_renew = false, updated_at = now()
         WHERE id = $3`,
        [now.toISOString(), end.toISOString(), existing.rows[0].id]
      );
    } else {
      await client.query(
        `INSERT INTO billing_subscriptions (
           id, subject_kind, user_id, trip_id, tier, status,
           current_period_start, current_period_end, source_payment_id, auto_renew
         ) VALUES ($1, 'user', $2, NULL, 'PAID', 'active', $3, $4, NULL, false)`,
        [`sub_${crypto.randomUUID()}`, userId, now.toISOString(), end.toISOString()]
      );
    }

    await client.query(
      `INSERT INTO billing_audit_log (actor_user_id, action, target_kind, target_ref, details_json)
       VALUES ($1, 'local.subscription.granted', 'user', $1::text, $2::jsonb)`,
      [userId, JSON.stringify({ tier: "PAID", days })]
    );
  });

  return getBillingMe(userId);
}

export async function claimTesterPrivilege(userId: string, secret: string): Promise<boolean> {
  if (process.env.BILLING_TESTER_CLAIM_ENABLED !== "true") return false;
  const production = process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";
  // Secret claims are a local/dev convenience only. Production tester access uses
  // the server-side email allowlist/DB privilege plus audited grant/revoke actions.
  if (production) return false;
  const expected = process.env.BILLING_TESTER_SECRET?.trim();
  if (!expected || !secret || !secureEquals(secret, expected)) return false;

  await query(
    `INSERT INTO billing_tester_privileges (user_id, can_override, note, updated_at)
     VALUES ($1, true, 'claimed-via-secret', now())
     ON CONFLICT (user_id) DO UPDATE SET can_override = true, note = EXCLUDED.note, expires_at = NULL, updated_at = now()`,
    [userId]
  );
  await query(
    `INSERT INTO billing_audit_log (actor_user_id, action, target_kind, target_ref, details_json)
     VALUES ($1, 'tester.claimed', 'user', $1::text, '{}'::jsonb)`,
    [userId]
  );
  return true;
}

export async function grantTesterSubscription(input: {
  actorUserId: string;
  targetKind: BillingTargetKind;
  tripId?: string | null;
  tier: BillingTier;
  days: number;
}) {
  if (!(await isBillingTester(input.actorUserId))) {
    throw Object.assign(new Error("Billing tester privilege required"), { status: 403, code: "BILLING_TESTER_REQUIRED" });
  }
  if (input.targetKind === "trip") {
    if (!input.tripId) throw Object.assign(new Error("tripId is required"), { status: 400, code: "TRIP_ID_REQUIRED" });
    const trip = await queryOne<{ owner_id: string }>("SELECT owner_id::text FROM trips WHERE id = $1", [input.tripId]);
    if (!trip) throw Object.assign(new Error("Trip not found"), { status: 404, code: "TRIP_NOT_FOUND" });
    if (trip.owner_id !== input.actorUserId) {
      throw Object.assign(new Error("Tester group overrides are limited to your own groups"), { status: 403, code: "TESTER_TRIP_FORBIDDEN" });
    }
  }

  const now = new Date();
  const end = new Date(now.getTime() + input.days * 86_400_000);
  const subjectId = input.targetKind === "user" ? input.actorUserId : input.tripId!;
  const subjectColumn = input.targetKind === "user" ? "user_id" : "trip_id";

  await withTransaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM billing_subscriptions
       WHERE subject_kind = $1 AND ${subjectColumn} = $2 AND status = 'active'
       FOR UPDATE`,
      [input.targetKind, subjectId]
    );
    if (existing.rows[0]) {
      await client.query(
        `UPDATE billing_subscriptions
         SET tier = $1, current_period_start = $2, current_period_end = $3,
             source_payment_id = NULL, status = 'active', cancelled_at = NULL,
             auto_renew = false, updated_at = now()
         WHERE id = $4`,
        [input.tier, now.toISOString(), end.toISOString(), existing.rows[0].id]
      );
    } else {
      await client.query(
        `INSERT INTO billing_subscriptions (
           id, subject_kind, user_id, trip_id, tier, status,
           current_period_start, current_period_end, source_payment_id, auto_renew
         ) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7, NULL, false)`,
        [
          `sub_${crypto.randomUUID()}`,
          input.targetKind,
          input.targetKind === "user" ? input.actorUserId : null,
          input.targetKind === "trip" ? input.tripId : null,
          input.tier,
          now.toISOString(),
          end.toISOString(),
        ]
      );
    }
    if (input.targetKind === "trip") {
      await client.query("UPDATE trips SET billing_mode = 'organizer', updated_at = now() WHERE id = $1", [input.tripId]);
    }
    await client.query(
      `INSERT INTO billing_audit_log (actor_user_id, action, target_kind, target_ref, details_json)
       VALUES ($1, 'tester.subscription.granted', $2, $3, $4::jsonb)`,
      [input.actorUserId, input.targetKind, subjectId, JSON.stringify({ tier: input.tier, days: input.days })]
    );
  });

  return getEffectiveBillingAccess(input.actorUserId, input.targetKind === "trip" ? input.tripId : null);
}

export async function revokeTesterSubscription(input: {
  actorUserId: string;
  targetKind: BillingTargetKind;
  tripId?: string | null;
}) {
  if (!(await isBillingTester(input.actorUserId))) {
    throw Object.assign(new Error("Billing tester privilege required"), { status: 403, code: "BILLING_TESTER_REQUIRED" });
  }
  const subjectId = input.targetKind === "user" ? input.actorUserId : input.tripId;
  if (!subjectId) throw Object.assign(new Error("tripId is required"), { status: 400, code: "TRIP_ID_REQUIRED" });
  if (input.targetKind === "trip") {
    const trip = await queryOne<{ owner_id: string }>("SELECT owner_id::text FROM trips WHERE id = $1", [subjectId]);
    if (!trip) throw Object.assign(new Error("Trip not found"), { status: 404, code: "TRIP_NOT_FOUND" });
    if (trip.owner_id !== input.actorUserId) {
      throw Object.assign(new Error("Tester group overrides are limited to your own groups"), { status: 403, code: "TESTER_TRIP_FORBIDDEN" });
    }
  }
  const column = input.targetKind === "user" ? "user_id" : "trip_id";
  await query(
    `UPDATE billing_subscriptions
     SET status = 'cancelled', cancelled_at = now(), updated_at = now()
     WHERE subject_kind = $1 AND ${column} = $2 AND status = 'active'`,
    [input.targetKind, subjectId]
  );
  await query(
    `INSERT INTO billing_audit_log (actor_user_id, action, target_kind, target_ref, details_json)
     VALUES ($1, 'tester.subscription.revoked', $2, $3, '{}'::jsonb)`,
    [input.actorUserId, input.targetKind, subjectId]
  );
}
