import { type ClassValue, clsx } from "clsx";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale } from "@/i18n/locales";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export type Currency = "BYN" | "EUR" | "USD" | "RUB";

export const SUPPORTED_CURRENCIES: Currency[] = ["BYN", "EUR", "USD", "RUB"];

// Явные символы валют — НЕ зависят от Intl/CLDR, поэтому EUR никогда не
// отрисуется как «?» даже в окружениях без данных о локали (VPS/SSR).
const CURRENCY_SYMBOL: Record<Currency, string> = {
  EUR: "€",
  USD: "$",
  BYN: "Br",
  RUB: "₽",
};

const CURRENCY_LABEL: Record<Currency, string> = {
  EUR: "€",
  USD: "$",
  BYN: "р.",
  RUB: "руб.",
};

function toCurrency(value: string): Currency {
  return (SUPPORTED_CURRENCIES as string[]).includes(value) ? (value as Currency) : "BYN";
}

/**
 * Компактное форматирование цены для UI (карточки тарифов, кнопки):
 * `formatPrice(13, "EUR")` → «€13»; `formatPrice(5, "BYN")` → «5 Br».
 * Число форматируется через Intl, символ — из явной таблицы.
 */
export function formatPrice(amount: number, currency: string = "EUR", locale?: string): string {
  const cur = toCurrency(currency);
  const formatted = new Intl.NumberFormat(BROWSER_LOCALE_TAGS[normalizeAppLocale(locale)], {
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
  // EUR/USD — символ ПЕРЕД числом, BYN/RUB — ПОСЛЕ.
  return cur === "EUR" || cur === "USD"
    ? `${CURRENCY_SYMBOL[cur]}${formatted}`
    : `${formatted} ${CURRENCY_SYMBOL[cur]}`;
}

/**
 * Полная форма валюты для текстов/смет: `formatCurrency(13, "RUB")` → «13 руб.».
 * Сохраняет прежнюю сигнатуру, но теперь безопасна относительно «?».
 */
export function formatCurrency(amount: number, currency: string = "BYN", locale?: string): string {
  const cur = toCurrency(currency);
  const symbol = CURRENCY_LABEL[cur];
  const formatted = new Intl.NumberFormat(BROWSER_LOCALE_TAGS[normalizeAppLocale(locale)], {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return cur === "EUR" || cur === "USD"
    ? `${CURRENCY_SYMBOL[cur]}${formatted}`
    : `${formatted} ${symbol}`;
}
