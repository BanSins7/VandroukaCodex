"use client";

import { startTransition, useEffect, useState, type ComponentType, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { I18nextProvider } from "react-i18next";
import type { i18n as I18nInstance } from "i18next";
import globalI18n, { changeAppLanguage, loadLocale, prefetchNamespace } from "@/i18n/config";
import { bundledMessages } from "@/i18n/messages";
import { MessagesGate } from "@/i18n/withMessages";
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

const noContent = () => ({ default: () => null });

/** On the server next/dynamic adds the file of the page's language to the HTML as a preload. */
const PRELOADS: Record<AppLocale, ComponentType> = {
  ru: dynamic(() => import("@/i18n/locales/ru/translation.json").then(noContent)),
  be: dynamic(() => import("@/i18n/locales/be/translation.json").then(noContent)),
  en: dynamic(() => import("@/i18n/locales/en/translation.json").then(noContent)),
  zh: dynamic(() => import("@/i18n/locales/zh/translation.json").then(noContent)),
};

function MessagesPreload({ locale }: { locale: AppLocale }) {
  if (typeof window !== "undefined") return null;
  const Preload = PRELOADS[locale];
  return <Preload />;
}

// The request starts together with this script, not with the first render, so
// the page usually becomes interactive without waiting.
prefetchNamespace("translation");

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
  const messages = bundledMessages(locale);
  if (!messages) return;
  if (instance.hasResourceBundle(locale, "translation")) {
    instance.removeResourceBundle(locale, "translation");
  }
  instance.addResourceBundle(locale, "translation", structuredClone(messages), true, true);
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
  // Only the first language is awaited here: a language switch must not replace
  // the application with an empty page, it loads its texts beforehand.
  const [firstLocale] = useState(locale);
  return (
    <>
      <MessagesPreload locale={firstLocale} />
      <MessagesGate locale={firstLocale} namespace="translation">
        <LocalizedApp locale={locale}>{children}</LocalizedApp>
      </MessagesGate>
    </>
  );
}

function LocalizedApp({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  const [instance] = useState(() => {
    const scoped = globalI18n.cloneInstance({ lng: locale });
    void scoped.changeLanguage(locale);
    return scoped;
  });
  const [cmsContent, setCmsContent] = useState<CmsSiteContentContextValue>(() => fallbackContext(locale));

  useEffect(() => {
    void changeAppLanguage(locale, instance);
  }, [instance, locale]);

  useEffect(() => {
    const controller = new AbortController();
    // Nothing changes on the first run: an update would interrupt the parts of
    // the page that are not interactive yet.
    setCmsContent((current) =>
      current.locale === locale && !current.loaded ? current : { ...current, locale, loaded: false },
    );

    // Overrides go on top of the bundled texts, so those have to be there first.
    const bundledReady = loadLocale(locale);
    fetch(`/api/cms/site-content?locale=${encodeURIComponent(locale)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`CMS site content request failed: ${response.status}`);
        const payload = (await response.json()) as CmsSiteContentPayload;
        await bundledReady;
        return payload;
      })
      .then((payload) => {
        if (controller.signal.aborted) return;
        applyCmsTranslations(globalI18n, locale, payload.translations ?? {});
        // A part of the page may still be waiting for its own texts. An urgent
        // update would replace that part with an empty placeholder.
        startTransition(() => setCmsContent(cmsContextFromPayload(payload)));

        // react-i18next listens to languageChanged. Emitting it refreshes mounted
        // translation hooks without remounting the application or losing form state.
        if (instance.language !== locale) return;
        instance.emit("languageChanged", locale);
        globalI18n.emit("languageChanged", locale);
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        console.warn("[cms/site-content] fallback to bundled content", error);
        restoreBundledTranslations(globalI18n, locale);
        startTransition(() => setCmsContent(fallbackContext(locale)));
        if (instance.language !== locale) return;
        instance.emit("languageChanged", locale);
        globalI18n.emit("languageChanged", locale);
      });

    return () => controller.abort();
  }, [instance, locale]);

  return (
    <I18nextProvider i18n={instance}>
      <CmsSiteContentProvider value={cmsContent}>{children}</CmsSiteContentProvider>
    </I18nextProvider>
  );
}
