import "server-only";
import { getPayload } from "payload";
import config from "@payload-config";
import { isPayloadDatabaseReachable } from "@/app/api/cms/payloadDatabase";
import type { AppEvent } from "@/landing/data/eventsData";
import { researchedEvents } from "@/landing/data/researchedEvents";
import { alesyaEventsFromRows } from "@/lib/cmsEventRows";

/**
 * Alesya must read the same editorial publication state as the public calendar.
 * Never put drafts, private CMS fields, or unapproved new events into AI context.
 * If Payload is unavailable the verified 179-series snapshot remains usable.
 * No mutable cross-request cache: an editor's published changes take effect at
 * the next question without rebuilding the independent locations RAG index.
 */
export async function readAlesyaPublishedEvents(): Promise<AppEvent[]> {
  try {
    if (!(await isPayloadDatabaseReachable())) return researchedEvents;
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
      depth: 0,
    });
    return alesyaEventsFromRows(result.docs);
  } catch (error) {
    console.warn("[Alesya CMS event knowledge] Falling back to verified events", error);
    return researchedEvents;
  }
}
