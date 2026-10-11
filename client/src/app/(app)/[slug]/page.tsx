import { notFound } from "next/navigation";
import { getPayload } from "payload";
import config from "@payload-config";

import { PublicLayout } from "@/components/PublicLayout";
import { DynamicCmsPage } from "@/components/pages/DynamicCmsPage";
import type { CmsPage } from "@/lib/useCmsPage";
import { createCmsRequestPageMetadata, requestAppLocale } from "@/lib/seo";

function safeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function loadPage(slug: string): Promise<CmsPage | null> {
  const locale = await requestAppLocale();
  const payload = await getPayload({ config });

  async function findForLocale(requestedLocale: string) {
    const [pageResult, blocksResult] = await Promise.all([
      payload.find({
        collection: "pages",
        overrideAccess: true,
        where: { and: [
          { slug: { equals: slug } },
          { locale: { equals: requestedLocale } },
          { status: { equals: "published" } },
        ] },
        sort: "-updatedAt",
        limit: 1,
        pagination: false,
      }),
      payload.find({
        collection: "page-blocks",
        overrideAccess: true,
        where: { and: [
          { page_slug: { equals: slug } },
          { locale: { equals: requestedLocale } },
          { status: { equals: "published" } },
        ] },
        sort: "position",
        limit: 200,
        pagination: false,
      }),
    ]);
    const page = pageResult.docs[0] as unknown as Record<string, unknown> | undefined;
    if (!page) return null;
    return JSON.parse(JSON.stringify({ ...page, blocks: blocksResult.docs })) as CmsPage;
  }

  return findForLocale(locale); // Only publish a dynamic page on languages with approved content.
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = safeSlug(rawSlug);
  return createCmsRequestPageMetadata(`/${slug}`, slug);
}

export default async function CmsDynamicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = safeSlug(rawSlug);
  if (!slug) notFound();

  try {
    const page = await loadPage(slug);
    if (!page) notFound();
    return (
      <PublicLayout>
        <DynamicCmsPage page={page} />
      </PublicLayout>
    );
  } catch (error) {
    console.error(`[cms/dynamic-page/${slug}]`, error);
    notFound();
  }
}
