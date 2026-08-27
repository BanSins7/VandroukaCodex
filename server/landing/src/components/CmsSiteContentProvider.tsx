import { useEffect, useState, type ReactNode } from "react";
import i18n, { BASE_TRANSLATION_RESOURCES } from "../i18n";
import { normalizeLocale, type AppLocale } from "../lib/locale";
import {
  DEFAULT_CMS_SITE_SETTINGS,
  type CmsSiteContentPayload,
} from "../lib/cmsSiteContent";
import {
  CmsSiteContentContextProvider,
  type CmsSiteContentContextValue,
} from "../contexts/CmsSiteContentContext";

function cloneBase(locale: AppLocale) {
  return JSON.parse(
    JSON.stringify(BASE_TRANSLATION_RESOURCES[locale]?.translation ?? {}),
  ) as Record<string, unknown>;
}

function restoreBundledTranslations(locale: AppLocale) {
  if (i18n.hasResourceBundle(locale, "translation")) {
    i18n.removeResourceBundle(locale, "translation");
  }
  i18n.addResourceBundle(locale, "translation", cloneBase(locale), true, true);
}

function applyCmsTranslations(locale: AppLocale, translations: Record<string, string>) {
  restoreBundledTranslations(locale);
  for (const [key, value] of Object.entries(translations)) {
    if (!key || typeof value !== "string" || !value.trim()) continue;
    i18n.addResource(locale, "translation", key, value);
  }
}

function fallback(locale: AppLocale): CmsSiteContentContextValue {
  return { locale, settings: DEFAULT_CMS_SITE_SETTINGS, links: [], media: {}, loaded: false };
}

export default function CmsSiteContentProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<AppLocale>(() => normalizeLocale(i18n.language));
  const [content, setContent] = useState<CmsSiteContentContextValue>(() => fallback(locale));

  useEffect(() => {
    const onLanguageChanged = (language: string) => setLocale(normalizeLocale(language));
    i18n.on("languageChanged", onLanguageChanged);
    return () => i18n.off("languageChanged", onLanguageChanged);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setContent((current) => ({ ...current, locale, loaded: false }));

    fetch(`/api/cms/site-content?locale=${encodeURIComponent(locale)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`CMS site content request failed: ${response.status}`);
        return (await response.json()) as CmsSiteContentPayload;
      })
      .then((payload) => {
        applyCmsTranslations(locale, payload.translations ?? {});
        i18n.emit("languageChanged", locale);
        setContent({
          locale,
          settings: payload.settings ?? DEFAULT_CMS_SITE_SETTINGS,
          links: Array.isArray(payload.links) ? payload.links : [],
          media: payload.media && typeof payload.media === "object" ? payload.media : {},
          loaded: true,
        });
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        console.warn("[landing/cms] fallback to bundled content", error);
        restoreBundledTranslations(locale);
        i18n.emit("languageChanged", locale);
        setContent(fallback(locale));
      });

    return () => controller.abort();
  }, [locale]);

  return <CmsSiteContentContextProvider value={content}>{children}</CmsSiteContentContextProvider>;
}
