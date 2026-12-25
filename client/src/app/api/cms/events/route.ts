import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { publicEventsFromRows } from "@/lib/cmsEventRows";
import { isPayloadDatabaseReachable } from "../payloadDatabase";

export async function GET() {
  try {
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ events: [], available: false });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "events",
      overrideAccess: true,
      where: {
        or: [
          { status: { equals: "published" } },
          { status: { equals: "archived" } },
        ],
      },
      sort: ["event_date", "position"],
      limit: 2000,
      pagination: false,
    });
    return NextResponse.json(
      {
        events: publicEventsFromRows(result.docs),
        available: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[api/cms/events]", error);
    return NextResponse.json({ events: [], available: false }, { status: 200 });
  }
}
