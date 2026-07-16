"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_LOCALE,
  LANGUAGE_STORAGE_KEY,
  getBrowserLocale,
  getLocaleFromPath,
  isSupportedLocale,
  persistLocale,
  readCookieLocale,
  stripLocaleFromPath,
  withLocale,
} from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";

export function LocaleBootstrap() {
  const { i18n: scopedI18n } = useTranslation();
  const pathname = usePathname();
  const normalizedPathname = stripLocaleFromPath(pathname || "/");
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const profileLanguage = useProfileStore((state) => state.profile.language);

  useEffect(() => {
    const localeFromPath = getLocaleFromPath(window.location.pathname);
    const storedLocale = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const cookieLocale = readCookieLocale();
    const locale =
      localeFromPath ??
      cookieLocale ??
      (isSupportedLocale(storedLocale) ? storedLocale : null) ??
      getBrowserLocale() ??
      DEFAULT_LOCALE;

    document.documentElement.lang = locale;
    persistLocale(locale);

    if (scopedI18n.language !== locale) {
      scopedI18n.changeLanguage(locale);
    }

    if (!localeFromPath && !window.location.pathname.startsWith("/api")) {
      router.replace(withLocale(`${window.location.pathname}${window.location.search}${window.location.hash}`, locale));
    }
  }, [pathname, router, scopedI18n]);

  useEffect(() => {
    if (!isAuthenticated || isGuest || !isSupportedLocale(profileLanguage)) return;
    if (normalizedPathname === "/auth" || normalizedPathname.startsWith("/auth/") || normalizedPathname === "/register") return;

    document.documentElement.lang = profileLanguage;
    persistLocale(profileLanguage);

    if (scopedI18n.language !== profileLanguage) {
      scopedI18n.changeLanguage(profileLanguage);
    }

    const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const localeFromPath = getLocaleFromPath(window.location.pathname);
    if (localeFromPath !== profileLanguage && !window.location.pathname.startsWith("/api")) {
      router.replace(withLocale(currentPath, profileLanguage));
    }
  }, [isAuthenticated, isGuest, normalizedPathname, profileLanguage, router, scopedI18n]);

  useEffect(() => {
    const syncLanguage = (lng: string) => {
      if (!isSupportedLocale(lng)) return;
      document.documentElement.lang = lng;
      persistLocale(lng);
    };

    scopedI18n.on("languageChanged", syncLanguage);
    return () => {
      scopedI18n.off("languageChanged", syncLanguage);
    };
  }, [scopedI18n]);

  return null;
}
