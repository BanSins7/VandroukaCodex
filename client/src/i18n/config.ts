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
import generatedBE7 from "./locales/be/generated-7.json";
import generatedZH0 from "./locales/zh/generated-0.json";
import generatedZH1 from "./locales/zh/generated-1.json";
import generatedZH2 from "./locales/zh/generated-2.json";
import generatedZH3 from "./locales/zh/generated-3.json";
import generatedZH4 from "./locales/zh/generated-4.json";
import generatedZH5 from "./locales/zh/generated-5.json";
import generatedZH6 from "./locales/zh/generated-6.json";
import generatedZH7 from "./locales/zh/generated-7.json";
import generatedRU7 from "./locales/ru/generated-7.json";
import generatedEN7 from "./locales/en/generated-7.json";
import landingResources from "../landing/data/i18nResources.json";
import {
  DEFAULT_LOCALE,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  getBrowserLocale,
  getLocaleFromPath,
  isSupportedLocale,
  readCookieLocale,
} from "./locales";
import type { AppLocale } from "./locales";

type TranslationTree = Record<string, unknown>;

function mergeTranslations(base: TranslationTree, overlay: TranslationTree) {
  const result = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    result[key] = value && typeof value === "object" && !Array.isArray(value)
      ? mergeTranslations((result[key] as TranslationTree) ?? {}, value as TranslationTree)
      : value;
  }
  return result;
}

const landingTranslations = landingResources as Record<AppLocale, { translation: TranslationTree }>;

function withLandingTranslations(locale: AppLocale, base: TranslationTree) {
  return mergeTranslations(base, landingTranslations[locale]?.translation ?? {});
}

const resources = {
  ru: { translation: withLandingTranslations("ru", mergeTranslations(translationRU, generatedRU7)) },
  en: { translation: withLandingTranslations("en", mergeTranslations(translationEN, generatedEN7)) },
  be: { translation: withLandingTranslations("be", [generatedBE0, generatedBE1, generatedBE2, generatedBE3, generatedBE4, generatedBE5, generatedBE6, generatedBE7].reduce(mergeTranslations, translationBE)) },
  zh: { translation: withLandingTranslations("zh", [generatedZH0, generatedZH1, generatedZH2, generatedZH3, generatedZH4, generatedZH5, generatedZH6, generatedZH7].reduce(mergeTranslations, translationZH)) },
};

const pathLanguage =
  typeof window !== "undefined" ? getLocaleFromPath(window.location.pathname) : null;
const savedLanguage =
  typeof window !== "undefined" ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
const cookieLanguage = readCookieLocale();
const hasExplicitLocale = savedLanguage !== null || cookieLanguage !== null;

// Если юзер уже переключал язык (сохранённый выбор) — используем его.
// Иначе на первом визите подбираем по браузеру/IP автоматически.
const initialLanguage =
  hasExplicitLocale
    ? (pathLanguage ?? cookieLanguage ?? (isSupportedLocale(savedLanguage) ? (savedLanguage as AppLocale) : null) ?? getBrowserLocale() ?? DEFAULT_LOCALE)
    : (cookieLanguage ?? pathLanguage ?? getBrowserLocale() ?? DEFAULT_LOCALE);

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
