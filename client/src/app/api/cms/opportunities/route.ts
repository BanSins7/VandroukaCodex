import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { isPayloadDatabaseReachable } from "../payloadDatabase";

type Row = Record<string, unknown>;

function getText(value: unknown) {
  return typeof value === "string" ? value : "";
}

function getId(row: Row) {
  return String(row.slug || row.id || "");
}

function toOpportunity(doc: unknown) {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};

  return {
    id: getId(row),
    title: getText(row.title),
    description: getText(row.description),
    image: getText(row.image),
    ctaLabel: getText(row.cta_label),
    ctaHref: getText(row.cta_href),
    featured: Boolean(row.featured),
  };
}

export async function GET() {
  try {
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ opportunities: [] });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "opportunities",
      overrideAccess: true,
      where: { status: { equals: "published" } },
      sort: "position",
      limit: 100,
      pagination: false,
    });
    return NextResponse.json({ opportunities: result.docs.map(toOpportunity) });
  } catch (error) {
    console.error("[api/cms/opportunities]", error);
    return NextResponse.json({ opportunities: [] }, { status: 200 });
  }
}
