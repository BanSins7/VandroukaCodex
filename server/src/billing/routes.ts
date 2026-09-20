import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { annualBillingEnabled, listBillingPlans, billingProviderMode, mockPaymentsAllowed, realBillingReady, webpayAdapterEnabled, webpayConfigured } from "./plans.js";
import {
  claimTesterPrivilege,
  createCheckout,
  getBillingMe,
  getEffectiveBillingAccess,
  getPaymentForUser,
  grantLocalPaidSubscription,
  grantTesterSubscription,
  localPaidShortcutAvailable,
  resolveMockPayment,
  revokeTesterSubscription,
  setQaPaidOverride,
  setTripBillingMode,
} from "./service.js";

export const billingRouter = Router();

const checkoutRateLimit = rateLimit({
  windowMs: 60_000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${(req as AuthedRequest).user?.sub ?? req.ip ?? "anon"}:billing-checkout`,
  message: { error: "Too many checkout attempts", code: "BILLING_RATE_LIMIT" },
});

const testerClaimRateLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${(req as AuthedRequest).user?.sub ?? req.ip ?? "anon"}:billing-tester-claim`,
  message: { error: "Too many tester access attempts", code: "BILLING_TESTER_RATE_LIMIT" },
});

function billingError(res: Response, error: unknown) {
  const candidate = error as { status?: number; code?: string; message?: string };
  return res.status(candidate?.status ?? 500).json({
    error: candidate?.message ?? "Billing error",
    code: candidate?.code ?? "BILLING_ERROR",
  });
}

billingRouter.get("/plans", (_req, res) => {
  return res.json({
    currency: "BYN",
    provider: {
      mode: billingProviderMode(),
      mockAvailable: mockPaymentsAllowed(),
      webpayReady: realBillingReady(),
      webpayCredentialsConfigured: webpayConfigured(),
      webpayAdapterEnabled: webpayAdapterEnabled(),
      annualEnabled: annualBillingEnabled(),
      localPaidShortcutAvailable: localPaidShortcutAvailable(),
    },
    items: listBillingPlans().map((plan) => ({
      ...plan,
      amount: plan.amountMinor / 100,
    })),
  });
});

billingRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  try {
    return res.json(await getBillingMe(req.user!.sub));
  } catch (error) {
    return billingError(res, error);
  }
});

const qaPaidModeSchema = z.object({ enabled: z.boolean() });
billingRouter.patch("/qa/paid-mode", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = qaPaidModeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid QA paid mode", code: "INVALID_QA_PAID_MODE" });
  try {
    return res.json(await setQaPaidOverride(req.user!.sub, parsed.data.enabled));
  } catch (error) {
    return billingError(res, error);
  }
});

billingRouter.post("/local/paid", requireAuth, async (req: AuthedRequest, res) => {
  try {
    return res.json(await grantLocalPaidSubscription(req.user!.sub, 30));
  } catch (error) {
    return billingError(res, error);
  }
});

billingRouter.get("/access/:tripId", requireAuth, async (req: AuthedRequest, res) => {
  try {
    return res.json(await getEffectiveBillingAccess(req.user!.sub, req.params.tripId!));
  } catch (error) {
    return billingError(res, error);
  }
});

const billingModeSchema = z.object({ mode: z.enum(["organizer", "individual"]) });
billingRouter.patch("/trips/:tripId/mode", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = billingModeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid billing mode", code: "INVALID_BILLING_MODE" });
  try {
    const mode = await setTripBillingMode(req.params.tripId!, req.user!.sub, parsed.data.mode);
    return res.json({ mode });
  } catch (error) {
    return billingError(res, error);
  }
});

const checkoutSchema = z.object({
  tier: z.enum(["PAID", "ESCORT"]),
  period: z.enum(["monthly", "annual"]),
  paymentMethod: z.enum(["card", "erip"]),
  targetKind: z.enum(["user", "trip"]),
  tripId: z.string().min(1).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(160),
});

billingRouter.post("/checkout", requireAuth, checkoutRateLimit, async (req: AuthedRequest, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid checkout payload", code: "INVALID_CHECKOUT_PAYLOAD" });
  try {
    const result = await createCheckout({ userId: req.user!.sub, ...parsed.data });
    return res.status(201).json(result);
  } catch (error) {
    return billingError(res, error);
  }
});

billingRouter.get("/payments/:paymentId", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const payment = await getPaymentForUser(req.user!.sub, req.params.paymentId!);
    if (!payment) return res.status(404).json({ error: "Payment not found", code: "PAYMENT_NOT_FOUND" });
    return res.json({ payment });
  } catch (error) {
    return billingError(res, error);
  }
});

const mockResolveSchema = z.object({ outcome: z.enum(["paid", "failed", "cancelled"]) });
billingRouter.post("/mock/payments/:paymentId/resolve", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = mockResolveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid mock outcome", code: "INVALID_MOCK_OUTCOME" });
  try {
    const payment = await resolveMockPayment(req.user!.sub, req.params.paymentId!, parsed.data.outcome);
    return res.json({ payment });
  } catch (error) {
    return billingError(res, error);
  }
});

const testerClaimSchema = z.object({ secret: z.string().min(1).max(512) });
billingRouter.post("/tester/claim", requireAuth, testerClaimRateLimit, async (req: AuthedRequest, res) => {
  const parsed = testerClaimSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid tester secret", code: "INVALID_TESTER_SECRET" });
  const claimed = await claimTesterPrivilege(req.user!.sub, parsed.data.secret);
  if (!claimed) return res.status(404).json({ error: "Tester access is unavailable", code: "TESTER_CLAIM_UNAVAILABLE" });
  return res.json({ ok: true, tester: true });
});

const testerGrantSchema = z.object({
  targetKind: z.enum(["user", "trip"]),
  tripId: z.string().min(1).nullable().optional(),
  tier: z.enum(["PAID", "ESCORT"]),
  days: z.number().int().min(1).max(3650).default(30),
});
billingRouter.post("/tester/grant", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = testerGrantSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid tester grant", code: "INVALID_TESTER_GRANT" });
  try {
    const access = await grantTesterSubscription({ actorUserId: req.user!.sub, ...parsed.data });
    return res.json({ access });
  } catch (error) {
    return billingError(res, error);
  }
});

const testerRevokeSchema = z.object({
  targetKind: z.enum(["user", "trip"]),
  tripId: z.string().min(1).nullable().optional(),
});
billingRouter.post("/tester/revoke", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = testerRevokeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid tester revoke", code: "INVALID_TESTER_REVOKE" });
  try {
    await revokeTesterSubscription({ actorUserId: req.user!.sub, ...parsed.data });
    return res.json({ ok: true });
  } catch (error) {
    return billingError(res, error);
  }
});

// Reserved endpoint: do not guess WebPay's signature contract before merchant docs/credentials arrive.
billingRouter.post("/webpay/callback", (_req, res) => {
  return res.status(503).json({
    error: "WebPay callback adapter is not configured yet",
    code: "WEBPAY_ADAPTER_PENDING",
  });
});
