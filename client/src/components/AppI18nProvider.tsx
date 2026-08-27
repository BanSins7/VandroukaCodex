"use client";

import { useEffect, useState, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import type { i18n as I18nInstance } from "i18next";
import globalI18n, { BASE_TRANSLATION_RESOURCES } from "@/i18n/config";
import type { AppLocale } from "@/i18n/locales";
import {
  CmsSiteContentProvider,
  cmsContextFromPayload,
  type CmsSiteContentContextValue,
} from "@/contexts/CmsSiteContentContext";
import {
  DEFAULT_CMS_SITE_SETTINGS,
  type CmsSiteContentPayload,
} from "@/lib/cmsSiteContent";

function fallbackContext(locale: AppLocale): CmsSiteContentContextValue {
  return {
    locale,
    settings: DEFAULT_CMS_SITE_SETTINGS,
    links: [],
    media: {},
    loaded: false,
  };
}

function restoreBundledTranslations(instance: I18nInstance, locale: AppLocale) {
  const bundled = JSON.parse(
    JSON.stringify(BASE_TRANSLATION_RESOURCES[locale].translation),
  ) as Record<string, unknown>;
  if (instance.hasResourceBundle(locale, "translation")) {
    instance.removeResourceBundle(locale, "translation");
  }
  instance.addResourceBundle(locale, "translation", bundled, true, true);
}

function applyCmsTranslations(
  instance: I18nInstance,
  locale: AppLocale,
  translations: Record<string, string>,
) {
  // Start from the bundled locale on every response. This is important when an
  // editor unpublishes or deletes a CMS override: stale values must disappear
  // immediately instead of surviving in the in-memory i18next store.
  restoreBundledTranslations(instance, locale);
  for (const [key, value] of Object.entries(translations)) {
    if (!key || typeof value !== "string" || value.trim().length === 0) continue;
    instance.addResource(locale, "translation", key, value);
  }
}

export function AppI18nProvider({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  const [instance] = useState(() => {
    const scoped = globalI18n.cloneInstance({ lng: locale });
    void scoped.changeLanguage(locale);
    return scoped;
  });
  const [cmsContent, setCmsContent] = useState<CmsSiteContentContextValue>(() => fallbackContext(locale));

  useEffect(() => {
    if (instance.language !== locale) void instance.changeLanguage(locale);
    if (globalI18n.language !== locale) void globalI18n.changeLanguage(locale);
  }, [instance, locale]);

  useEffect(() => {
    const controller = new AbortController();
    setCmsContent((current) => ({ ...current, locale, loaded: false }));

    fetch(`/api/cms/site-content?locale=${encodeURIComponent(locale)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`CMS site content request failed: ${response.status}`);
        return (await response.json()) as CmsSiteContentPayload;
      })
      .then((payload) => {
        applyCmsTranslations(instance, locale, payload.translations ?? {});
        applyCmsTranslations(globalI18n, locale, payload.translations ?? {});
        setCmsContent(cmsContextFromPayload(payload));

        // react-i18next listens to languageChanged. Emitting it refreshes mounted
        // translation hooks without remounting the application or losing form state.
        instance.emit("languageChanged", locale);
        globalI18n.emit("languageChanged", locale);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        console.warn("[cms/site-content] fallback to bundled content", error);
        restoreBundledTranslations(instance, locale);
        restoreBundledTranslations(globalI18n, locale);
        instance.emit("languageChanged", locale);
        globalI18n.emit("languageChanged", locale);
        setCmsContent(fallbackContext(locale));
      });

    return () => controller.abort();
  }, [instance, locale]);

  return (
    <I18nextProvider i18n={instance}>
      <CmsSiteContentProvider value={cmsContent}>{children}</CmsSiteContentProvider>
    </I18nextProvider>
  );
}
