"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import i18n from "@/i18n/config";
import {
  DEFAULT_LOCALE,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  getLocaleFromPath,
  isSupportedLocale,
  withLocale,
} from "@/i18n/locales";

function persistLocale(locale: string) {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  document.cookie = `${LANGUAGE_COOKIE_KEY}=${locale};path=/;max-age=31536000;samesite=lax`;
}

if (typeof window !== "undefined") {
  const localeFromPath = getLocaleFromPath(window.location.pathname);
  if (!localeFromPath && !window.location.pathname.startsWith("/api")) {
    const storedLocale = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const locale = isSupportedLocale(storedLocale) ? storedLocale : DEFAULT_LOCALE;
    persistLocale(locale);
    const target = withLocale(`${window.location.pathname}${window.location.search}${window.location.hash}`, locale);
    window.location.replace(target);
  }
}

export function LocaleBootstrap() {
  const pathname = usePathname();

  useEffect(() => {
    const localeFromPath = getLocaleFromPath(window.location.pathname);
    const storedLocale = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const locale = localeFromPath ?? (isSupportedLocale(storedLocale) ? storedLocale : DEFAULT_LOCALE);

    document.documentElement.lang = locale;
    persistLocale(locale);

    if (i18n.language !== locale) {
      i18n.changeLanguage(locale);
    }
  }, [pathname]);

  useEffect(() => {
    const syncLanguage = (lng: string) => {
      if (!isSupportedLocale(lng)) return;
      document.documentElement.lang = lng;
      persistLocale(lng);
    };

    i18n.on("languageChanged", syncLanguage);
    return () => {
      i18n.off("languageChanged", syncLanguage);
    };
  }, []);

  return null;
}
