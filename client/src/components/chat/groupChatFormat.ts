/** How the group chat writes dates, replies and Alesya's answers. */
import { format, isToday, isYesterday } from "date-fns";
import { be, enUS, ru, zhCN } from "date-fns/locale";
import { normalizeAppLocale } from "../../lib/dateUtils";

const DATE_FNS_LOCALES = { ru, en: enUS, be, zh: zhCN } as const;

export function formatMessageDay(value: string, locale: string, today: string, yesterday: string) {
  const date = new Date(value);
  if (isToday(date)) return today;
  if (isYesterday(date)) return yesterday;
  return format(date, "d MMMM", { locale: DATE_FNS_LOCALES[normalizeAppLocale(locale)] });
}

export function formatMessageTime(value: string) {
  return format(new Date(value), "HH:mm");
}

export function formatFullTime(value: string, locale: string) {
  return format(new Date(value), "d MMMM yyyy, HH:mm", { locale: DATE_FNS_LOCALES[normalizeAppLocale(locale)] });
}

export function formatReplyPreview(text: string, maxLength = 100): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).trim()}…`;
}

/** Alesya's answer without the list of sources; null means there is nothing to show. */
export function alesyaAnswerText(text: string): string | null {
  const withoutSources = text.replace(/\n*(?:---\s*)?\n*\*\*(?:Источники|Sources):\*\*[\s\S]*$/i, "").trim();
  return /^QA deterministic OpenRouter response$/i.test(withoutSources) ? null : withoutSources;
}
