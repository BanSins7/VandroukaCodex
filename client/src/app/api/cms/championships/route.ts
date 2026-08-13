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

function toJuryMember(doc: unknown) {
  if (!doc || typeof doc !== "object") return null;
  const row = doc as Row;

  return {
    id: getId(row),
    name: getText(row.name),
    role: getText(row.role),
    organization: getText(row.organization),
    bio: getText(row.bio),
    image: getText(row.image),
  };
}

function toChampionship(doc: unknown) {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};

  return {
    id: getId(row),
    title: getText(row.title),
    excerpt: getText(row.excerpt),
    description: getText(row.description),
    image: getText(row.image),
    location: getText(row.location),
    startDate: getText(row.start_date) || null,
    endDate: getText(row.end_date) || null,
    featured: Boolean(row.featured),
    jury: Array.isArray(row.jury) ? row.jury.map(toJuryMember).filter(Boolean) : [],
  };
}

export async function GET() {
  try {
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ championships: [] });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "championships",
      overrideAccess: true,
      where: { status: { equals: "published" } },
      sort: "position",
      depth: 1,
      limit: 100,
      pagination: false,
    });
    return NextResponse.json({ championships: result.docs.map(toChampionship) });
  } catch (error) {
    console.error("[api/cms/championships]", error);
    return NextResponse.json({ championships: [] }, { status: 200 });
  }
}
