"use client";

import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import translationRU from "./locales/ru/translation.json";
import translationEN from "./locales/en/translation.json";
import translationBE from "./locales/be/translation.json";
import translationZH from "./locales/zh/translation.json";
import {
  DEFAULT_LOCALE,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  getBrowserLocale,
  getLocaleFromPath,
  isSupportedLocale,
} from "./locales";

const resources = {
  ru: { translation: translationRU },
  en: { translation: translationEN },
  be: { translation: translationBE },
  zh: { translation: translationZH },
};

const getCookieLanguage = () => {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${LANGUAGE_COOKIE_KEY}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
};

const pathLanguage =
  typeof window !== "undefined" ? getLocaleFromPath(window.location.pathname) : null;
const savedLanguage =
  typeof window !== "undefined" ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
const cookieLanguage = getCookieLanguage();
const initialLanguage =
  pathLanguage ??
  (isSupportedLocale(savedLanguage) ? savedLanguage : null) ??
  (isSupportedLocale(cookieLanguage) ? cookieLanguage : null) ??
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
