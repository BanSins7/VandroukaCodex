import { createContext, useContext, type ReactNode } from "react";
import {
  DEFAULT_CMS_SITE_SETTINGS,
  type CmsMediaItem,
  type CmsSiteLink,
  type CmsSiteSettings,
} from "../lib/cmsSiteContent";
import type { AppLocale } from "../lib/locale";

export type CmsSiteContentContextValue = {
  locale: AppLocale;
  settings: CmsSiteSettings;
  links: CmsSiteLink[];
  media: Record<string, CmsMediaItem>;
  loaded: boolean;
};

const CmsSiteContentContext = createContext<CmsSiteContentContextValue | null>(null);

export function CmsSiteContentContextProvider({
  value,
  children,
}: {
  value: CmsSiteContentContextValue;
  children: ReactNode;
}) {
  return <CmsSiteContentContext.Provider value={value}>{children}</CmsSiteContentContext.Provider>;
}

export function useCmsSiteContent(): CmsSiteContentContextValue {
  return useContext(CmsSiteContentContext) ?? {
    locale: "ru",
    settings: DEFAULT_CMS_SITE_SETTINGS,
    links: [],
    media: {},
    loaded: false,
  };
}
