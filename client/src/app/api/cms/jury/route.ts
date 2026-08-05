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
  const row = doc && typeof doc === "object" ? (doc as Row) : {};

  return {
    id: getId(row),
    name: getText(row.name),
    role: getText(row.role),
    organization: getText(row.organization),
    bio: getText(row.bio),
    image: getText(row.image),
  };
}

export async function GET() {
  try {
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ jury: [] });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "jury-members",
      overrideAccess: true,
      where: { status: { equals: "published" } },
      sort: "position",
      limit: 200,
      pagination: false,
    });
    return NextResponse.json({ jury: result.docs.map(toJuryMember) });
  } catch (error) {
    console.error("[api/cms/jury]", error);
    return NextResponse.json({ jury: [] }, { status: 200 });
  }
}
