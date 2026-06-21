import { Router, Request, Response } from "express";
import { body } from "express-validator";
import { createCheckoutToken, getBepaidConfigStatus, verifyWebhookSignature } from "../lib/bepaid";
import { validate } from "../middleware/validate";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { query, queryOne } from "../db/pool";

const router = Router();

// ── POST /payments/checkout ───────────────────────────────────────────────────
// Returns a bePaid redirect URL. Client should redirect user to it.
router.post(
  "/checkout",
  requireAuth,
  [
    body("kind").isIn(["subscription", "booking"]),
    body("amount").isFloat({ min: 0.01 }),
    body("planTier").optional().isIn(["PAID", "ESCORT"]),
    body("bookingId").optional().isUUID(),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    const userId = req.user!.sub;
    const { kind, amount, planTier, bookingId } = req.body as {
      kind: "subscription" | "booking";
      amount: number;
      planTier?: string;
      bookingId?: string;
    };

    const user = await queryOne<{ id: string; email: string; name: string }>(
      "SELECT id, email, name FROM users WHERE id = $1",
      [userId]
    );
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const orderId = `${kind}-${userId}-${Date.now()}`;
    const description =
      kind === "subscription"
        ? `Vandrouka подписка — тариф ${planTier ?? "PAID"}`
        : `Vandrouka бронирование #${bookingId ?? ""}`;

    const frontendUrl = (process.env.FRONTEND_URL ?? "http://localhost:3000").split(",")[0].trim();
    const serverUrl = `${req.protocol}://${req.get("host")}`;
    const bepaidConfig = getBepaidConfigStatus();
    if (!bepaidConfig.configured) {
      console.error("[payments] bePaid config missing:", bepaidConfig.missing.join(", "));
      res.status(503).json({
        error: "Payment gateway unavailable",
        code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      });
      return;
    }

    try {
      const result = await createCheckoutToken({
        amount,
        orderId,
        description,
        customer: { email: user.email, firstName: user.name },
        returnUrl: `${frontendUrl}/dashboard/settings?payment_status=done`,
        notificationUrl: `${serverUrl}/api/payments/webhook`,
      });

      // Persist pending payment record so webhook can correlate
      await query(
        `INSERT INTO payment_orders (order_id, user_id, kind, plan_tier, booking_id, amount, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         ON CONFLICT (order_id) DO NOTHING`,
        [orderId, userId, kind, planTier ?? null, bookingId ?? null, amount]
      );

      res.json({ redirectUrl: result.redirectUrl });
    } catch (err) {
      console.error("[payments] Checkout error:", err);
      res.status(502).json({ error: "Payment gateway unavailable" });
    }
  }
);

// ── POST /payments/webhook ────────────────────────────────────────────────────
// bePaid sends a notification here after payment completes / fails.
// Registered in BEPAID merchant dashboard as Notification URL.
router.post("/webhook", async (req: Request, res: Response) => {
  const rawBody: string = (req as any).rawBody ?? "";
  const signature = req.headers["x-signature"] as string | undefined;

  if (signature && process.env.BEPAID_WEBHOOK_SECRET) {
    if (!verifyWebhookSignature(rawBody, signature)) {
      res.status(401).json({ error: "Invalid signature" });
      return;
    }
  }

  let payload: any;
  try {
    payload = typeof req.body === "object" ? req.body : JSON.parse(rawBody);
  } catch {
    res.status(400).json({ error: "Invalid JSON" });
    return;
  }

  const txn = payload?.transaction ?? payload;
  const status: string = txn?.status ?? "";
  const orderId: string = txn?.tracking_id ?? "";

  if (!orderId) {
    res.status(400).json({ error: "Missing tracking_id" });
    return;
  }

  const order = await queryOne<{
    order_id: string;
    user_id: string;
    kind: string;
    plan_tier: string | null;
    booking_id: string | null;
    amount: number;
  }>("SELECT * FROM payment_orders WHERE order_id = $1", [orderId]);

  if (!order) {
    // Unknown order — acknowledge and ignore
    res.json({ ok: true });
    return;
  }

  if (status === "successful" || status === "completed") {
    if (order.kind === "subscription" && order.plan_tier) {
      const tier = order.plan_tier;
      const now = new Date();
      const end = new Date(now);
      end.setMonth(end.getMonth() + 1);

      // Expire any previous active subscriptions for this user
      await query(
        "UPDATE subscriptions SET status = 'expired', updated_at = NOW() WHERE user_id = $1 AND status = 'active'",
        [order.user_id]
      );
      await query(
        `INSERT INTO subscriptions (user_id, tier, status, start_date, end_date, amount_paid, payment_method)
         VALUES ($1, $2, 'active', $3, $4, $5, 'bepaid')`,
        [order.user_id, tier, now, end, order.amount]
      );
      await query(
        "UPDATE users SET subscription_tier = $1, updated_at = NOW() WHERE id = $2",
        [tier, order.user_id]
      );
    } else if (order.kind === "booking" && order.booking_id) {
      await query(
        "UPDATE bookings SET payment_status = 'paid', updated_at = NOW() WHERE id = $1",
        [order.booking_id]
      );
    }

    await query("UPDATE payment_orders SET status = 'paid' WHERE order_id = $1", [orderId]);
  } else if (status === "failed" || status === "expired") {
    await query("UPDATE payment_orders SET status = $1 WHERE order_id = $2", [status, orderId]);
  }

  res.json({ ok: true });
});

export default router;
