export const SUPPORTED_LOCALES = ["ru", "en", "be", "zh"] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "ru";
export const LANGUAGE_STORAGE_KEY = "language";
export const LANGUAGE_COOKIE_KEY = "vandrouka.language";

export const LOCALE_LABELS: Record<AppLocale, { name: string; flag: string }> = {
  ru: { name: "Русский", flag: "🇷🇺" },
  be: { name: "Беларуская", flag: "🇧🇾" },
  en: { name: "English", flag: "🇬🇧" },
  zh: { name: "中文", flag: "🇨🇳" },
};

export function isSupportedLocale(value: string | null | undefined): value is AppLocale {
  return Boolean(value && SUPPORTED_LOCALES.includes(value as AppLocale));
}

export function getBrowserLocale(): AppLocale | null {
  if (typeof navigator === "undefined") return null;
  const candidates = [navigator.language, ...(navigator.languages ?? [])]
    .map((value) => value?.split("-")[0])
    .filter(Boolean);
  return candidates.find(isSupportedLocale) ?? null;
}

export function getLocaleFromPath(pathname: string): AppLocale | null {
  const segment = pathname.split("/").filter(Boolean)[0];
  return isSupportedLocale(segment) ? segment : null;
}

export function stripLocaleFromPath(pathname: string): string {
  const locale = getLocaleFromPath(pathname);
  if (!locale) return pathname || "/";
  const stripped = pathname.replace(new RegExp(`^/${locale}(?=/|$)`), "") || "/";
  return stripped.startsWith("/") ? stripped : `/${stripped}`;
}

export function withLocale(pathname: string, locale: AppLocale): string {
  const [pathWithQuery, hash = ""] = (pathname || "/").split("#");
  const [pathOnly, query = ""] = pathWithQuery.split("?");
  const cleanPath = stripLocaleFromPath(pathOnly || "/");
  const localizedPath = cleanPath === "/" ? `/${locale}` : `/${locale}${cleanPath}`;
  return `${localizedPath}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}
