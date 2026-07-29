// Static fallback rates (EUR base). Updated by refreshRates() on app start.
const FALLBACK_RATES: Record<string, number> = {
  EUR: 1,
  USD: 1.08,
  BYN: 3.52,
  RUB: 99.5,
};

const LS_KEY = "vdk_currency_rates";
const LS_TS_KEY = "vdk_currency_rates_ts";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

let _rates: Record<string, number> = loadCached() ?? { ...FALLBACK_RATES };

function loadCached(): Record<string, number> | null {
  if (typeof window === "undefined") return null;
  try {
    const ts = Number(localStorage.getItem(LS_TS_KEY) ?? 0);
    if (Date.now() - ts > CACHE_TTL_MS) return null;
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Returns current exchange rates (EUR base). Always returns synchronously from cache. */
export function getRates(): Record<string, number> {
  return _rates;
}

/** Convert amount from EUR to target currency. */
export function convertFromEur(amount: number, currency: string): number {
  const rate = _rates[currency] ?? FALLBACK_RATES[currency] ?? 1;
  return amount * rate;
}

/** Convert amount to EUR (base). */
export function convertToEur(amount: number, currency: string): number {
  const rate = _rates[currency] ?? FALLBACK_RATES[currency] ?? 1;
  return amount / rate;
}

/** Convert amount between any two supported currencies. */
export function convertCurrency(amount: number, from: string, to: string): number {
  if (from === to) return amount;
  return convertFromEur(convertToEur(amount, from), to);
}

/** Onboarding budget slider anchors in BYN (default currency). */
export const ONBOARDING_BUDGET_SLIDER_MIN_BYN = 0;
export const ONBOARDING_BUDGET_SLIDER_MAX_BYN = 1_000_000;
export const ONBOARDING_BUDGET_SLIDER_STEP_BYN = 1_000;

export function getOnboardingBudgetSliderBounds(currency: string): {
  min: number;
  max: number;
  step: number;
} {
  const min = Math.round(convertCurrency(ONBOARDING_BUDGET_SLIDER_MIN_BYN, "BYN", currency));
  const max = Math.round(convertCurrency(ONBOARDING_BUDGET_SLIDER_MAX_BYN, "BYN", currency));
  const step = Math.max(1, Math.round(convertCurrency(ONBOARDING_BUDGET_SLIDER_STEP_BYN, "BYN", currency)));
  return { min, max, step };
}

export function roundToBudgetStep(amount: number, currency: string): number {
  const { min, max, step } = getOnboardingBudgetSliderBounds(currency);
  const rounded = Math.round(amount / step) * step;
  return Math.min(max, Math.max(min, rounded));
}

/**
 * Refresh rates in background. Falls back silently to cached/static values.
 * Called once on app mount from Providers.tsx.
 */
export async function refreshRates(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const res = await fetch(
      "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.json",
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return;
    const data = await res.json();
    const eur = data?.eur as Record<string, number> | undefined;
    if (!eur) return;
    const fresh: Record<string, number> = {
      EUR: 1,
      USD: eur["usd"] ?? FALLBACK_RATES.USD,
      BYN: eur["byn"] ?? FALLBACK_RATES.BYN,
      RUB: eur["rub"] ?? FALLBACK_RATES.RUB,
    };
    _rates = fresh;
    localStorage.setItem(LS_KEY, JSON.stringify(fresh));
    localStorage.setItem(LS_TS_KEY, String(Date.now()));
  } catch {
    // Network error — keep cached/fallback, do not throw
  }
}
