/** EUR-base rates — keep in sync with client/src/lib/currencyRates.ts */
const RATES: Record<string, number> = {
  EUR: 1,
  USD: 1.08,
  BYN: 3.52,
  RUB: 99.5,
};

export function convertCurrency(amount: number, from: string, to: string): number {
  if (from === to) return amount;
  const fromRate = RATES[from] ?? 1;
  const toRate = RATES[to] ?? 1;
  const eur = amount / fromRate;
  return Math.round(eur * toRate * 100) / 100;
}
