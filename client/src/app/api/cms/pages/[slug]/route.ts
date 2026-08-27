import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { normalizeAppLocale } from "@/i18n/locales";
import { isPayloadDatabaseReachable } from "../../payloadDatabase";

function safeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function response(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await params;
  const slug = safeSlug(rawSlug);
  const locale = normalizeAppLocale(req.nextUrl.searchParams.get("locale"));

  if (!slug) return response({ page: null }, 404);

  try {
    if (!(await isPayloadDatabaseReachable())) return response({ page: null }, 404);

    const payload = await getPayload({ config });
    const findContent = async (requestedLocale: string) => {
      const [pageResult, blocksResult] = await Promise.all([
        payload.find({
          collection: "pages",
          overrideAccess: true,
          where: {
            and: [
              { slug: { equals: slug } },
              { locale: { equals: requestedLocale } },
              { status: { equals: "published" } },
            ],
          },
          sort: "-updatedAt",
          limit: 1,
        }),
        payload.find({
          collection: "page-blocks",
          overrideAccess: true,
          where: {
            and: [
              { page_slug: { equals: slug } },
              { locale: { equals: requestedLocale } },
              { status: { equals: "published" } },
            ],
          },
          sort: "position",
          limit: 200,
          pagination: false,
        }),
      ]);
      const page = pageResult.docs[0] as unknown as Record<string, unknown> | undefined;
      const blocks = blocksResult.docs;
      if (!page && blocks.length === 0) return null;
      return {
        ...(page ?? {
          id: `blocks:${slug}:${requestedLocale}`,
          slug,
          locale: requestedLocale,
          status: "published",
          title: "",
        }),
        blocks,
      };
    };

    const localized = await findContent(locale);
    if (localized) return response({ page: localized });

    if (locale !== "ru") {
      const fallback = await findContent("ru");
      if (fallback) return response({ page: fallback, fallbackLocale: "ru" });
    }

    return response({ page: null }, 404);
  } catch (error) {
    console.error("[api/cms/pages/[slug]]", error);
    return response({ page: null }, 404);
  }
}
