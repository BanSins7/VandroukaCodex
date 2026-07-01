"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import i18n from "@/i18n/config";
import {
  DEFAULT_LOCALE,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  getBrowserLocale,
  getLocaleFromPath,
  isSupportedLocale,
  withLocale,
} from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";

function persistLocale(locale: string) {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  document.cookie = `${LANGUAGE_COOKIE_KEY}=${locale};path=/;max-age=31536000;samesite=lax`;
}

export function LocaleBootstrap() {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const profileLanguage = useProfileStore((state) => state.profile.language);

  useEffect(() => {
    const localeFromPath = getLocaleFromPath(window.location.pathname);
    const storedLocale = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const cookieLocale = document.cookie.match(new RegExp(`(?:^|; )${LANGUAGE_COOKIE_KEY}=([^;]+)`))?.[1];
    const locale =
      localeFromPath ??
      (isSupportedLocale(storedLocale) ? storedLocale : null) ??
      (isSupportedLocale(cookieLocale) ? cookieLocale : null) ??
      getBrowserLocale() ??
      DEFAULT_LOCALE;

    document.documentElement.lang = locale;
    persistLocale(locale);

    if (i18n.language !== locale) {
      i18n.changeLanguage(locale);
    }

    if (!localeFromPath && !window.location.pathname.startsWith("/api")) {
      router.replace(withLocale(`${window.location.pathname}${window.location.search}${window.location.hash}`, locale));
    }
  }, [pathname, router]);

  useEffect(() => {
    if (!isAuthenticated || isGuest || !isSupportedLocale(profileLanguage)) return;

    document.documentElement.lang = profileLanguage;
    persistLocale(profileLanguage);

    if (i18n.language !== profileLanguage) {
      i18n.changeLanguage(profileLanguage);
    }

    const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const localeFromPath = getLocaleFromPath(window.location.pathname);
    if (localeFromPath !== profileLanguage && !window.location.pathname.startsWith("/api")) {
      router.replace(withLocale(currentPath, profileLanguage));
    }
  }, [isAuthenticated, isGuest, profileLanguage, router]);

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

