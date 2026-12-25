"use client";

import i18n, { type i18n as I18nInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  getBrowserLocale,
  getLocaleFromPath,
  normalizeAppLocale,
  readStoredLocale,
  readCookieLocale,
  type AppLocale,
} from "./locales";
import { bundledMessages, loadMessages, onMessages, type I18nNamespace } from "./messages";

const pathLanguage =
  typeof window !== "undefined" ? getLocaleFromPath(window.location.pathname) : null;

const initialLanguage =
  pathLanguage ??
  readStoredLocale() ??
  readCookieLocale() ??
  getBrowserLocale() ??
  DEFAULT_LOCALE;

// Инициализируем только один раз
if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {},
    lng: initialLanguage,
    // Every dictionary has the same keys (npm run check:i18n), so a second
    // language is never downloaded only to fill gaps.
    fallbackLng: false,
    supportedLngs: [...SUPPORTED_LOCALES],
    debug: false,
    interpolation: {
      escapeValue: false,
    },
  });
  // All scoped instances share this store. It gets a copy, because i18next
  // edits its texts when the CMS overrides them.
  onMessages((locale, namespace, messages) => {
    i18n.addResourceBundle(locale, namespace, structuredClone(messages), true, true);
  });
}

/** Everything the open page has asked for; a language switch loads the same set. */
const usedNamespaces = new Set<I18nNamespace>(["translation"]);

/** Loads a language with everything the open page needs. False means it is not available now. */
export async function loadLocale(locale: AppLocale): Promise<boolean> {
  try {
    await Promise.all([...usedNamespaces].map((namespace) => loadMessages(locale, namespace)));
    return true;
  } catch (error) {
    console.warn(`[i18n] ${locale} could not be loaded`, error);
    return false;
  }
}

/** Switches the given instances once the texts are there; otherwise keeps the current language. */
export async function changeAppLanguage(locale: AppLocale, ...instances: I18nInstance[]): Promise<boolean> {
  if (!(await loadLocale(locale))) return false;
  await Promise.all(
    [i18n, ...instances].map((instance) =>
      instance.language === locale ? undefined : instance.changeLanguage(locale),
    ),
  );
  return true;
}

/** The download the caller has to wait for, or nothing when the texts are already there. */
export function requireNamespace(locale: AppLocale, namespace: I18nNamespace): Promise<void> | undefined {
  usedNamespaces.add(namespace);
  return bundledMessages(locale, namespace) ? undefined : loadMessages(locale, namespace);
}

/** Starts the download for the page's language before the component that needs it renders. */
export function prefetchNamespace(namespace: I18nNamespace): void {
  if (typeof window === "undefined") return;
  loadMessages(normalizeAppLocale(document.documentElement.lang), namespace).catch(() => {
    // The component asks again when it renders and reports the failure.
  });
}

export default i18n;
