import crypto from "crypto";

const BASE_URL = process.env.BEPAID_BASE_URL ?? "https://checkout.bepaid.by";
const SHOP_ID = process.env.BEPAID_SHOP_ID ?? "";
const SECRET_KEY = process.env.BEPAID_SECRET_KEY ?? "";

export function getBepaidConfigStatus() {
  const missing = [
    ["BEPAID_SHOP_ID", SHOP_ID],
    ["BEPAID_SECRET_KEY", SECRET_KEY],
    ["BEPAID_WEBHOOK_SECRET", process.env.BEPAID_WEBHOOK_SECRET ?? ""],
  ]
    .filter(([, value]) => !String(value).trim())
    .map(([name]) => name);

  return {
    configured: missing.length === 0,
    missing,
    baseUrl: BASE_URL,
  };
}

export interface CheckoutParams {
  amount: number;
  currency?: string;
  orderId: string;
  description: string;
  customer: {
    email: string;
    firstName?: string;
    lastName?: string;
  };
  returnUrl: string;
  notificationUrl: string;
}

export interface CheckoutResult {
  redirectUrl: string;
  token: string;
}

export async function createCheckoutToken(params: CheckoutParams): Promise<CheckoutResult> {
  const config = getBepaidConfigStatus();
  if (!config.configured) {
    throw new Error(`bePaid is not configured. Missing: ${config.missing.join(", ")}`);
  }

  const body = {
    checkout: {
      test: process.env.NODE_ENV !== "production",
      transaction_type: "payment",
      order: {
        amount: Math.round(params.amount * 100),
        currency: params.currency ?? process.env.BEPAID_CURRENCY ?? "BYN",
        description: params.description,
        tracking_id: params.orderId,
      },
      settings: {
        success_url: params.returnUrl,
        fail_url: params.returnUrl,
        notification_url: params.notificationUrl,
        customer_fields: {
          hidden: ["email"],
          read_only: ["email"],
        },
      },
      customer: {
        email: params.customer.email,
        first_name: params.customer.firstName ?? "",
        last_name: params.customer.lastName ?? "",
      },
    },
  };

  const response = await fetch(`${BASE_URL}/ctp/api/checkouts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${SHOP_ID}:${SECRET_KEY}`).toString("base64")}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`bePaid API error ${response.status}: ${text}`);
  }

  const data = await response.json();
  return {
    redirectUrl: data.checkout?.redirect_url ?? `${BASE_URL}/checkout?token=${data.checkout?.token}`,
    token: data.checkout?.token ?? "",
  };
}

export function verifyWebhookSignature(rawBody: string, headerSignature: string): boolean {
  const webhookSecret = process.env.BEPAID_WEBHOOK_SECRET ?? "";
  const computed = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  const computedBuffer = Buffer.from(computed, "hex");
  const headerBuffer = Buffer.from(headerSignature, "hex");
  return computedBuffer.length === headerBuffer.length && crypto.timingSafeEqual(computedBuffer, headerBuffer);
}
