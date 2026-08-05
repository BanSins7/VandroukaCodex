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

function toEvent(doc: unknown) {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};

  return {
    id: getId(row),
    title: getText(row.title),
    category: getText(row.category),
    description: getText(row.description),
    image: getText(row.image),
    location: getText(row.location),
    price: getText(row.price),
    monthIndex: Number(row.month_index ?? 0),
  };
}

export async function GET() {
  try {
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ events: [] });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "events",
      overrideAccess: true,
      where: { status: { equals: "published" } },
      sort: "month_index,position",
      limit: 300,
      pagination: false,
    });
    return NextResponse.json({ events: result.docs.map(toEvent) });
  } catch (error) {
    console.error("[api/cms/events]", error);
    return NextResponse.json({ events: [] }, { status: 200 });
  }
}
