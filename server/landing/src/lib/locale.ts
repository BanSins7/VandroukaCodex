import { useLocation } from "react-router-dom";
import i18n from "../i18n";

export const SUPPORTED_LOCALES = ["ru", "en", "be", "zh"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];
export const LOCALE_TAGS: Record<AppLocale, string> = {
  ru: "ru-BY",
  be: "be-BY",
  en: "en-US",
  zh: "zh-CN",
};

export function isAppLocale(value: string | null | undefined): value is AppLocale {
  return Boolean(value && SUPPORTED_LOCALES.includes(value as AppLocale));
}

export function localeFromPath(pathname: string): AppLocale | null {
  const segment = pathname.split("/").filter(Boolean)[0];
  return isAppLocale(segment) ? segment : null;
}

export function normalizeLocale(value: string | null | undefined): AppLocale {
  const short = value?.split("-")[0];
  return isAppLocale(short) ? short : "ru";
}

export function withLocale(pathname: string, locale: AppLocale): string {
  const [pathWithQuery, hash = ""] = pathname.split("#");
  const [pathOnly, query = ""] = pathWithQuery.split("?");
  const existingLocale = localeFromPath(pathOnly);
  const clean = existingLocale
    ? pathOnly.replace(new RegExp(`^/${existingLocale}(?=/|$)`), "") || "/"
    : pathOnly || "/";
  const localized = clean === "/" ? `/${locale}` : `/${locale}${clean}`;
  return `${localized}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}

export function useLocalizedPath() {
  const location = useLocation();
  const locale = localeFromPath(location.pathname) ?? normalizeLocale(i18n.language);
  return {
    locale,
    href: (pathname: string) => withLocale(pathname, locale),
  };
}
