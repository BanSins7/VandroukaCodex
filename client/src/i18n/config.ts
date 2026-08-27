"use client";

import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import translationRU from "./locales/ru/translation.json";
import translationEN from "./locales/en/translation.json";
import translationBE from "./locales/be/translation.json";
import translationZH from "./locales/zh/translation.json";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  getBrowserLocale,
  getLocaleFromPath,
  readStoredLocale,
  readCookieLocale,
  type AppLocale,
} from "./locales";
export const BASE_TRANSLATION_RESOURCES = {
  ru: { translation: translationRU },
  en: { translation: translationEN },
  be: { translation: translationBE },
  zh: { translation: translationZH },
} satisfies Record<AppLocale, { translation: Record<string, unknown> }>;

const pathLanguage =
  typeof window !== "undefined" ? getLocaleFromPath(window.location.pathname) : null;
const savedLanguage = readStoredLocale();
const cookieLanguage = readCookieLocale();

const initialLanguage =
  pathLanguage ??
  savedLanguage ??
  cookieLanguage ??
  getBrowserLocale() ??
  DEFAULT_LOCALE;

// Инициализируем только один раз
if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: BASE_TRANSLATION_RESOURCES,
    lng: initialLanguage,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: [...SUPPORTED_LOCALES],
    debug: false,
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
