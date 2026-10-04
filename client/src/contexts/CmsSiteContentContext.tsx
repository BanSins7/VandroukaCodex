"use client";

import { createContext, useContext, type ReactNode } from "react";
import {
  DEFAULT_CMS_SITE_SETTINGS,
  normalizeCmsLogoUrl,
  type CmsMediaItem,
  type CmsSiteContentPayload,
  type CmsSiteLink,
  type CmsSiteSettings,
} from "@/lib/cmsSiteContent";
import type { AppLocale } from "@/i18n/locales";

export type CmsSiteContentContextValue = {
  locale: AppLocale;
  settings: CmsSiteSettings;
  links: CmsSiteLink[];
  media: Record<string, CmsMediaItem>;
  loaded: boolean;
};

const CmsSiteContentContext = createContext<CmsSiteContentContextValue | null>(null);

export function CmsSiteContentProvider({
  value,
  children,
}: {
  value: CmsSiteContentContextValue;
  children: ReactNode;
}) {
  return <CmsSiteContentContext.Provider value={value}>{children}</CmsSiteContentContext.Provider>;
}

export function useCmsSiteContent(): CmsSiteContentContextValue {
  return (
    useContext(CmsSiteContentContext) ?? {
      locale: "ru",
      settings: DEFAULT_CMS_SITE_SETTINGS,
      links: [],
      media: {},
      loaded: false,
    }
  );
}

export function cmsContextFromPayload(payload: CmsSiteContentPayload, loaded = true): CmsSiteContentContextValue {
  return {
    locale: payload.locale,
    settings: {
      ...payload.settings,
      logoUrl: normalizeCmsLogoUrl(payload.settings.logoUrl),
    },
    links: payload.links,
    media: payload.media ?? {},
    loaded,
  };
}
