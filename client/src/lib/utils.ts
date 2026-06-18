import { type ClassValue, clsx } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

const CURRENCY_LOCALE: Record<string, string> = {
  BYN: "ru-BY",
  EUR: "de-DE",
  USD: "en-US",
  RUB: "ru-RU",
};

export function formatCurrency(amount: number, currency: string = "BYN") {
  return new Intl.NumberFormat(CURRENCY_LOCALE[currency] ?? "ru-BY", {
    style: "currency",
    currency,
  }).format(amount);
}
