export type BillingTier = "PAID" | "ESCORT";
export type BillingPeriod = "monthly" | "annual";
export type BillingPaymentMethod = "card" | "erip";

export type BillingPlan = {
  tier: BillingTier;
  period: BillingPeriod;
  amountMinor: number;
  currency: "BYN";
  placeholderPrice: boolean;
};

function readMinorEnv(name: string, fallback: number): { value: number; placeholder: boolean } {
  const raw = process.env[name]?.trim();
  if (!raw) return { value: fallback, placeholder: true };
  const normalized = raw.replace(",", ".");
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`[billing] ${name} must be a positive BYN amount`);
  }
  return { value: Math.round(amount * 100), placeholder: false };
}

const paidMonthly = readMinorEnv("BILLING_PAID_MONTHLY_BYN", 1300);
const escortMonthly = readMinorEnv("BILLING_ESCORT_MONTHLY_BYN", 3300);
const paidAnnual = readMinorEnv("BILLING_PAID_ANNUAL_BYN", paidMonthly.value * 10);
const escortAnnual = readMinorEnv("BILLING_ESCORT_ANNUAL_BYN", escortMonthly.value * 10);

const PLAN_MAP: Record<BillingTier, Record<BillingPeriod, BillingPlan>> = {
  PAID: {
    monthly: {
      tier: "PAID",
      period: "monthly",
      amountMinor: paidMonthly.value,
      currency: "BYN",
      placeholderPrice: paidMonthly.placeholder,
    },
    annual: {
      tier: "PAID",
      period: "annual",
      amountMinor: paidAnnual.value,
      currency: "BYN",
      placeholderPrice: paidAnnual.placeholder,
    },
  },
  ESCORT: {
    monthly: {
      tier: "ESCORT",
      period: "monthly",
      amountMinor: escortMonthly.value,
      currency: "BYN",
      placeholderPrice: escortMonthly.placeholder,
    },
    annual: {
      tier: "ESCORT",
      period: "annual",
      amountMinor: escortAnnual.value,
      currency: "BYN",
      placeholderPrice: escortAnnual.placeholder,
    },
  },
};

export function getBillingPlan(tier: BillingTier, period: BillingPeriod): BillingPlan {
  return PLAN_MAP[tier][period];
}

export function listBillingPlans(): BillingPlan[] {
  return [
    PLAN_MAP.PAID.monthly,
    PLAN_MAP.PAID.annual,
    PLAN_MAP.ESCORT.monthly,
    PLAN_MAP.ESCORT.annual,
  ];
}

export function annualBillingEnabled(): boolean {
  return process.env.BILLING_ANNUAL_ENABLED?.trim().toLowerCase() === "true";
}

export function listPurchasableBillingPlans(): BillingPlan[] {
  const monthly = [PLAN_MAP.PAID.monthly, PLAN_MAP.ESCORT.monthly];
  return annualBillingEnabled()
    ? [...monthly, PLAN_MAP.PAID.annual, PLAN_MAP.ESCORT.annual]
    : monthly;
}

export function billingProviderMode(): "mock" | "webpay" {
  const configured = process.env.BILLING_PROVIDER?.trim().toLowerCase();
  if (configured === "webpay") return "webpay";
  if (configured === "mock") return "mock";
  return process.env.APP_ENV === "production" || process.env.NODE_ENV === "production" ? "webpay" : "mock";
}

export function mockPaymentsAllowed(): boolean {
  if (billingProviderMode() !== "mock") return false;
  // The local simulator is deliberately impossible to enable in production.
  // Tester subscription overrides are a separate, audited mechanism.
  const production = process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";
  return !production;
}

export function webpayConfigured(): boolean {
  return Boolean(
    process.env.WEBPAY_SHOP_ID?.trim()
    && process.env.WEBPAY_SECRET?.trim()
    && process.env.WEBPAY_CHECKOUT_URL?.trim()
  );
}

export function webpayAdapterEnabled(): boolean {
  return process.env.WEBPAY_ADAPTER_ENABLED?.trim().toLowerCase() === "true";
}

export function realBillingReady(): boolean {
  if (billingProviderMode() !== "webpay") return false;
  if (!webpayConfigured()) return false;
  if (!webpayAdapterEnabled()) return false;
  return listPurchasableBillingPlans().every((plan) => !plan.placeholderPrice);
}
