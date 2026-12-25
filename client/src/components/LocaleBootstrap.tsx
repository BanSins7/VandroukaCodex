"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { changeAppLanguage } from "@/i18n/config";
import {
  DEFAULT_LOCALE,
  getBrowserLocale,
  getLocaleFromPath,
  isSupportedLocale,
  persistLocale,
  readCookieLocale,
  readStoredLocale,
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
    const storedLocale = readStoredLocale();
    const cookieLocale = readCookieLocale();
    const isAuthRoute =
      normalizedPathname === "/auth" ||
      normalizedPathname.startsWith("/auth/") ||
      normalizedPathname === "/register";
    const eligibleProfileLocale =
      isAuthenticated &&
      !isGuest &&
      !isAuthRoute &&
      isSupportedLocale(profileLanguage)
        ? profileLanguage
        : null;
    const locale =
      localeFromPath ??
      storedLocale ??
      eligibleProfileLocale ??
      cookieLocale ??
      getBrowserLocale() ??
      DEFAULT_LOCALE;

    document.documentElement.lang = locale;
    persistLocale(locale, { explicit: false });

    if (scopedI18n.language !== locale) {
      void changeAppLanguage(locale, scopedI18n);
    }

    if (!localeFromPath && !window.location.pathname.startsWith("/api")) {
      router.replace(withLocale(`${window.location.pathname}${window.location.search}${window.location.hash}`, locale));
    }
  }, [isAuthenticated, isGuest, normalizedPathname, pathname, profileLanguage, router, scopedI18n]);

  useEffect(() => {
    if (
      !isAuthenticated ||
      isGuest ||
      !isSupportedLocale(profileLanguage) ||
      readStoredLocale() ||
      getLocaleFromPath(window.location.pathname)
    ) return;
    if (normalizedPathname === "/auth" || normalizedPathname.startsWith("/auth/") || normalizedPathname === "/register") return;

    document.documentElement.lang = profileLanguage;
    persistLocale(profileLanguage, { explicit: false });

    if (scopedI18n.language !== profileLanguage) {
      void changeAppLanguage(profileLanguage, scopedI18n);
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
      persistLocale(lng, { explicit: false });
    };

    scopedI18n.on("languageChanged", syncLanguage);
    return () => {
      scopedI18n.off("languageChanged", syncLanguage);
    };
  }, [scopedI18n]);

  return null;
}
