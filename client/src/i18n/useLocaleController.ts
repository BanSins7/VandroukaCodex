"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import globalI18n from "@/i18n/config";
import { persistLocale, withLocale, type AppLocale } from "@/i18n/locales";
import { showToast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";

export function useLocaleController() {
  const { i18n } = useTranslation();
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const setLanguage = useProfileStore((state) => state.setLanguage);
  const [pendingLocale, setPendingLocale] = useState<AppLocale | null>(null);
  const latestLocale = useRef<AppLocale | null>(null);

  const changeLocale = useCallback(async (locale: AppLocale) => {
    latestLocale.current = locale;
    setPendingLocale(locale);
    try {
      persistLocale(locale);
      document.documentElement.lang = locale;

      await Promise.all([
        i18n.language === locale ? Promise.resolve() : i18n.changeLanguage(locale),
        globalI18n.language === locale ? Promise.resolve() : globalI18n.changeLanguage(locale),
      ]);

      if (latestLocale.current !== locale) {
        const desiredLocale = latestLocale.current;
        if (desiredLocale) {
          await Promise.all([
            i18n.language === desiredLocale ? Promise.resolve() : i18n.changeLanguage(desiredLocale),
            globalI18n.language === desiredLocale ? Promise.resolve() : globalI18n.changeLanguage(desiredLocale),
          ]);
        }
        return;
      }

      const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      router.replace(withLocale(currentPath, locale));

      if (isAuthenticated && !isGuest) {
        const synced = await setLanguage(locale);
        if (!synced) {
          const localizedT = i18n.getFixedT(locale);
          showToast.info(localizedT("languageSwitcher.localOnly"));
        }
      }
    } finally {
      if (latestLocale.current === locale) {
        setPendingLocale(null);
      }
    }
  }, [i18n, isAuthenticated, isGuest, router, setLanguage]);

  return { changeLocale, pendingLocale };
}
