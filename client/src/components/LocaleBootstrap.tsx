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
} from "@/i18n/locales";

function persistLocale(locale: string) {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  document.cookie = `${LANGUAGE_COOKIE_KEY}=${locale};path=/;max-age=31536000;samesite=lax`;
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

