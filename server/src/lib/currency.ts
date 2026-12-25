/**
 * Exchange rates, units per 1 EUR. The worker downloads them and stores them in
 * currency_rates; every API process reads that table and the browser takes the
 * same numbers from GET /api/currency-rates. Conversion never waits for the network.
 */
import { query, withTransaction } from "../db.js";

export type CurrencyRates = {
  base: "EUR";
  rates: Record<string, number>;
  date: string | null;
  source: string;
};

/** Used until the first download succeeds. Mirrored in client/src/lib/currencyRates.ts. */
const FALLBACK_RATES: Record<string, number> = { EUR: 1, USD: 1.08, BYN: 3.52, RUB: 99.5 };
const FALLBACK_SOURCE = "static-config-v1";
const DOWNLOAD_SOURCE = "currency-api";
const DOWNLOAD_URLS = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.json",
  "https://latest.currency-api.pages.dev/v1/currencies/eur.json",
];
/** A rate this many times away from the fallback is treated as a broken feed. */
const MAX_DEVIATION = 3;
const RELOAD_MS = 10 * 60 * 1000;
const DOWNLOAD_MS = 6 * 60 * 60 * 1000;

let current: CurrencyRates = { base: "EUR", rates: { ...FALLBACK_RATES }, date: null, source: FALLBACK_SOURCE };

export function currencyRates(): CurrencyRates {
  return current;
}

export function convertCurrency(amount: number, from: string, to: string): number {
  if (from === to) return amount;
  const fromRate = current.rates[from] ?? 1;
  const toRate = current.rates[to] ?? 1;
  const eur = amount / fromRate;
  return Math.round(eur * toRate * 100) / 100;
}

/** What to record next to a converted amount. */
export function conversionStamp(): { source: string; date: string } {
  return { source: current.source, date: current.date ?? new Date().toISOString().slice(0, 10) };
}

/** Rates from a feed answer, or null if any of them is missing or implausible. */
export function parseCurrencyFeed(body: unknown): { date: string; rates: Record<string, number> } | null {
  const feed = body as { date?: unknown; eur?: Record<string, unknown> } | null;
  if (typeof feed?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(feed.date) || !feed.eur) return null;
  const rates: Record<string, number> = { EUR: 1 };
  for (const [currency, fallback] of Object.entries(FALLBACK_RATES)) {
    if (currency === "EUR") continue;
    const rate = feed.eur[currency.toLowerCase()];
    if (typeof rate !== "number" || !(rate > fallback / MAX_DEVIATION && rate < fallback * MAX_DEVIATION)) return null;
    rates[currency] = rate;
  }
  return { date: feed.date, rates };
}

export async function loadStoredCurrencyRates(): Promise<void> {
  const rows = await query<{ currency: string; rate: string; rate_date: string; source: string }>(
    "SELECT currency, rate, rate_date::text AS rate_date, source FROM currency_rates"
  );
  const stored = Object.fromEntries(rows.map((row) => [row.currency, Number(row.rate)]));
  if (Object.keys(FALLBACK_RATES).some((currency) => !(stored[currency]! > 0))) return;
  current = { base: "EUR", rates: stored, date: rows[0]!.rate_date, source: rows[0]!.source };
}

export async function storeCurrencyRates(feed: { date: string; rates: Record<string, number> }): Promise<void> {
  await withTransaction(async (client) => {
    for (const [currency, rate] of Object.entries(feed.rates)) {
      await client.query(
        `INSERT INTO currency_rates (currency, rate, rate_date, source, fetched_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (currency) DO UPDATE SET
           rate = EXCLUDED.rate, rate_date = EXCLUDED.rate_date,
           source = EXCLUDED.source, fetched_at = EXCLUDED.fetched_at`,
        [currency, rate, feed.date, DOWNLOAD_SOURCE]
      );
    }
  });
}

async function downloadCurrencyRates(): Promise<void> {
  for (const url of DOWNLOAD_URLS) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      const feed = response.ok ? parseCurrencyFeed(await response.json()) : null;
      if (!feed) throw new Error(`unusable answer (${response.status})`);
      await storeCurrencyRates(feed);
      console.log(`[currency] rates of ${feed.date} stored`);
      return;
    } catch (err) {
      console.warn("[currency] download failed:", err instanceof Error ? err.message : err);
    }
  }
}

/** Worker: keeps the stored rates fresh. */
export function startCurrencyRateDownloads(): void {
  void downloadCurrencyRates();
  setInterval(() => void downloadCurrencyRates(), DOWNLOAD_MS).unref();
}

/** Web process: follows the stored rates. */
export async function followStoredCurrencyRates(): Promise<void> {
  const reload = () =>
    loadStoredCurrencyRates().catch((err) => {
      console.warn("[currency] stored rates unavailable:", err instanceof Error ? err.message : err);
    });
  await reload();
  setInterval(() => void reload(), RELOAD_MS).unref();
}
