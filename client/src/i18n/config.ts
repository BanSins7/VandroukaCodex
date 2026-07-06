"use client";

import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import translationRU from "./locales/ru/translation.json";
import translationEN from "./locales/en/translation.json";
import translationBE from "./locales/be/translation.json";
import translationZH from "./locales/zh/translation.json";
import generatedBE0 from "./locales/be/generated-0.json";
import generatedBE1 from "./locales/be/generated-1.json";
import generatedBE2 from "./locales/be/generated-2.json";
import generatedBE3 from "./locales/be/generated-3.json";
import generatedBE4 from "./locales/be/generated-4.json";
import generatedBE5 from "./locales/be/generated-5.json";
import generatedBE6 from "./locales/be/generated-6.json";
import generatedZH0 from "./locales/zh/generated-0.json";
import generatedZH1 from "./locales/zh/generated-1.json";
import generatedZH2 from "./locales/zh/generated-2.json";
import generatedZH3 from "./locales/zh/generated-3.json";
import generatedZH4 from "./locales/zh/generated-4.json";
import generatedZH5 from "./locales/zh/generated-5.json";
import generatedZH6 from "./locales/zh/generated-6.json";
import {
  DEFAULT_LOCALE,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  getBrowserLocale,
  getLocaleFromPath,
  isSupportedLocale,
  readCookieLocale,
} from "./locales";

function mergeTranslations(base: Record<string, unknown>, overlay: Record<string, unknown>) {
  const result = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    result[key] = value && typeof value === "object" && !Array.isArray(value)
      ? mergeTranslations((result[key] as Record<string, unknown>) ?? {}, value as Record<string, unknown>)
      : value;
  }
  return result;
}

const resources = {
  ru: { translation: translationRU },
  en: { translation: translationEN },
  be: { translation: [generatedBE0, generatedBE1, generatedBE2, generatedBE3, generatedBE4, generatedBE5, generatedBE6].reduce(mergeTranslations, translationBE) },
  zh: { translation: [generatedZH0, generatedZH1, generatedZH2, generatedZH3, generatedZH4, generatedZH5, generatedZH6].reduce(mergeTranslations, translationZH) },
};

const pathLanguage =
  typeof window !== "undefined" ? getLocaleFromPath(window.location.pathname) : null;
const savedLanguage =
  typeof window !== "undefined" ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
const cookieLanguage = readCookieLocale();
const initialLanguage =
  pathLanguage ??
  cookieLanguage ??
  (isSupportedLocale(savedLanguage) ? savedLanguage : null) ??
  getBrowserLocale() ??
  DEFAULT_LOCALE;

// Инициализируем только один раз
if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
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
