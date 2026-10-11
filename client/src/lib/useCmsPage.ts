"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeAppLocale, type AppLocale } from "@/i18n/locales";

export type CmsRichTextNode = {
  type?: string;
  text?: string;
  format?: number | string;
  tag?: string;
  listType?: string;
  url?: string;
  fields?: {
    url?: string;
    newTab?: boolean;
  };
  children?: CmsRichTextNode[];
};

export type CmsRichTextValue = {
  root?: CmsRichTextNode;
};

export type CmsPageBlock = {
  id: string | number;
  status?: "draft" | "published";
  page_slug: string;
  locale?: AppLocale;
  position?: number | null;
  kind: "section" | "callout" | "image" | "cta" | "faq";
  eyebrow?: string | null;
  title?: string | null;
  body?: CmsRichTextValue | null;
  media_slot?: string | null;
  cta_label?: string | null;
  cta_href?: string | null;
  cta_external?: boolean | null;
};

export type CmsPage = {
  id: string | number;
  slug: string;
  locale?: AppLocale;
  status?: "draft" | "published";
  title: string;
  subtitle?: string | null;
  body?: CmsRichTextValue | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  blocks?: CmsPageBlock[];
};

function hasVisibleText(node: CmsRichTextNode | undefined): boolean {
  if (!node) return false;
  if (typeof node.text === "string" && node.text.trim().length > 0) return true;
  return Array.isArray(node.children) && node.children.some(hasVisibleText);
}

export function hasCmsBody(page: CmsPage | null): boolean {
  return Boolean(page?.body?.root && hasVisibleText(page.body.root));
}

export function hasCmsBlocks(page: CmsPage | null): boolean {
  return Boolean(page?.blocks?.length);
}

export function useCmsPage(slug: string) {
  const { i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.resolvedLanguage ?? i18n.language);
  const [pageState, setPageState] = useState<{ locale: AppLocale; page: CmsPage | null } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setPageState(null);

    fetch(`/api/cms/pages/${encodeURIComponent(slug)}?locale=${encodeURIComponent(locale)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`CMS page request failed: ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (payload?.page && typeof payload.page === "object") {
          setPageState({ locale, page: payload.page as CmsPage });
        }
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") {
          console.warn(`[cms/page/${slug}/${locale}] fallback to built-in content`, error);
        }
      });

    return () => controller.abort();
  }, [locale, slug]);

  // Guard against a one-frame flash of the previous language before effects run.
  return pageState?.locale === locale ? pageState.page : null;
}
