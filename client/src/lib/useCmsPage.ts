"use client";

import { useEffect, useState } from "react";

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

export type CmsPage = {
  id: string | number;
  slug: string;
  status?: "draft" | "published";
  title: string;
  subtitle?: string | null;
  body?: CmsRichTextValue | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
};

function hasVisibleText(node: CmsRichTextNode | undefined): boolean {
  if (!node) return false;
  if (typeof node.text === "string" && node.text.trim().length > 0) return true;
  return Array.isArray(node.children) && node.children.some(hasVisibleText);
}

export function hasCmsBody(page: CmsPage | null): boolean {
  return Boolean(page?.body?.root && hasVisibleText(page.body.root));
}

export function useCmsPage(slug: string) {
  const [page, setPage] = useState<CmsPage | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/pages/${encodeURIComponent(slug)}`, {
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
          setPage(payload.page as CmsPage);
        }
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") {
          console.warn(`[cms/page/${slug}] fallback to built-in content`, error);
        }
      });

    return () => controller.abort();
  }, [slug]);

  return page;
}
