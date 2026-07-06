"use client";

import { useEffect, useState, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import globalI18n from "@/i18n/config";
import type { AppLocale } from "@/i18n/locales";

export function AppI18nProvider({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  const [instance] = useState(() => {
    const scoped = globalI18n.cloneInstance({ lng: locale });
    void scoped.changeLanguage(locale);
    return scoped;
  });

  useEffect(() => {
    if (instance.language !== locale) void instance.changeLanguage(locale);
    if (globalI18n.language !== locale) void globalI18n.changeLanguage(locale);
  }, [instance, locale]);

  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
}
