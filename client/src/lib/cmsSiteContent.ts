import type { AppLocale } from "@/i18n/locales";

export type CmsLinkZone =
  | "primary"
  | "footer-product"
  | "footer-company"
  | "landing-legal"
  | "app-footer";

export type CmsSiteLink = {
  id: string;
  zone: CmsLinkZone;
  label: string;
  href: string;
  external: boolean;
  position: number;
};

export type CmsMediaItem = {
  id: string;
  slotKey: string;
  kind: "image" | "video";
  url: string;
  alt: string;
  author?: string;
  license?: string;
  attribution?: string;
};

export type CmsSiteSettings = {
  siteName: string;
  logoUrl: string;
  contactEmail: string;
  infoEmail: string;
  supportEmail: string;
  privacyEmail: string;
  legalEmail: string;
  phone: string;
  address: string;
  legalAddress: string;
  hours: string;
  companyLegalName: string;
  unp: string;
  registrationInfo: string;
  heroSummerVideo: string;
  heroWinterVideo: string;
  defaultOgImage: string;
  seoTitle: string;
  seoDescription: string;
  footerCopyright: string;
  developerName: string;
  developerUrl: string;
};

export type CmsSiteContentPayload = {
  locale: AppLocale;
  translations: Record<string, string>;
  settings: CmsSiteSettings;
  links: CmsSiteLink[];
  media: Record<string, CmsMediaItem>;
};

export const DEFAULT_CMS_SITE_SETTINGS: CmsSiteSettings = {
  siteName: "BELTRIP",
  logoUrl: "/beltrip-logo.webp",
  contactEmail: "beltripplanner@gmail.com",
  infoEmail: "beltripplanner@gmail.com",
  supportEmail: "beltripplanner@gmail.com",
  privacyEmail: "privacy@beltripplanner.com",
  legalEmail: "beltripplanner@gmail.com",
  phone: "+375 29 1273222",
  address: "",
  legalAddress: "",
  hours: "",
  companyLegalName: "Самозанятый Гюрханель Ю.А.",
  unp: "KB1657786",
  registrationInfo: "",
  heroSummerVideo: "/hero-summer.webm",
  heroWinterVideo: "/hero-winter.webm",
  defaultOgImage: "/opengraph-image",
  seoTitle: "",
  seoDescription: "",
  footerCopyright: "BELTRIP · Самозанятый Гюрханель Ю.А.",
  developerName: "dioxoid.com",
  developerUrl: "https://dioxoid.com",
};

export function cmsLinksForZone(links: CmsSiteLink[], zone: CmsLinkZone) {
  return links
    .filter((link) => link.zone === zone)
    .sort((left, right) => left.position - right.position);
}

export function cmsMediaForSlot(
  media: Record<string, CmsMediaItem> | undefined,
  slotKey: string,
  fallback = "",
) {
  return media?.[slotKey]?.url || fallback;
}

export function isExternalCmsHref(href: string) {
  return /^(https:\/\/|mailto:|tel:)/i.test(href);
}
