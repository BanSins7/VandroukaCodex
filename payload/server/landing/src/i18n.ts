import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import resources from "./i18nResources.json";

export const BASE_TRANSLATION_RESOURCES = resources;

if (typeof window !== "undefined") {
  try {
    const current = localStorage.getItem("vandrouka.language.preference");
    const legacy = localStorage.getItem("language");
    if (!current && legacy && ["ru", "en", "be", "zh"].includes(legacy)) {
      localStorage.setItem("vandrouka.language.preference", legacy);
      localStorage.removeItem("language");
    }
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'ru',
    supportedLngs: ['ru', 'en', 'be', 'zh'],
    interpolation: {
      escapeValue: false, // react already safes from xss
    },
    detection: {
      order: ['path', 'localStorage', 'cookie', 'navigator', 'htmlTag'],
      lookupLocalStorage: 'vandrouka.language.preference',
      lookupCookie: 'vandrouka.language',
      caches: ['localStorage', 'cookie'],
      cookieMinutes: 525600,
    }
  });

i18n.on("languageChanged", (language) => {
  const locale = ["ru", "en", "be", "zh"].includes(language.split("-")[0])
    ? language.split("-")[0]
    : "ru";
  document.documentElement.lang = locale;
});

export default i18n;
