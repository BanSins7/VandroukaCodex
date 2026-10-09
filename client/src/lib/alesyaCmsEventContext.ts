import "server-only";
import { getPayload } from "payload";
import config from "@payload-config";
import { isPayloadDatabaseReachable } from "@/app/api/cms/payloadDatabase";
import { allEvents, curateCalendarEvents, type AppEvent } from "@/landing/data/eventsData";

/**
 * Alesya must read the same editorial publication state as the public calendar.
 * Never put drafts, private CMS fields, or unapproved new events into AI context.
 * If Payload is unavailable the verified 179-series snapshot remains usable.
 * No mutable cross-request cache: an editor's published changes take effect at
 * the next question without rebuilding the independent locations RAG index.
 */
function publicEventFromDoc(value: unknown): AppEvent | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const text = (key: string) => typeof row[key] === "string" ? (row[key] as string).trim() : "";
  const optionalText = (key: string) => text(key) || undefined;
  const nullableCoord = (key: string) => {
    const raw = row[key];
    if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) return null;
    const number = Number(raw);
    return Number.isFinite(number) ? number : null;
  };
  const status = text("status");
  if (status !== "published" && status !== "archived") return null;
  const verification = text("verification_status");
  // A historical, auto-seeded row can only serve as legacy fallback.
  // A new editorial event has to pass the published + verified gate.
  if (status === "published" && verification !== "verified") return null;
  if (status === "archived" && verification !== "verified" && verification !== "historical") return null;
  const title = text("title");
  const id = text("slug") || String(row.id || "").trim();
  if (!id || !title) return null;
  const eventDate = optionalText("event_date") ?? null;
  const rawLink = text("link");
  const derivedMonth = eventDate?.match(/^\d{4}-(\d{2})-/)?.[1];
  const monthNumber = derivedMonth ? Number(derivedMonth) - 1 : Number(row.month_index);
  const event: AppEvent = {
    id,
    title,
    category: text("category"),
    description: text("description"),
    image: text("image"),
    location: optionalText("location"),
    price: optionalText("price"),
    status,
    verificationStatus: verification,
    eventDate,
    eventEndDate: optionalText("event_end_date") ?? null,
    dateLabel: optionalText("date_label"),
    monthIndex: Number.isInteger(monthNumber) && monthNumber >= 0 && monthNumber <= 11 ? monthNumber : undefined,
    link: /^https?:\/\//i.test(rawLink) ? rawLink : undefined,
    organizer: optionalText("organizer"),
    phone: optionalText("phone"),
    email: optionalText("email"),
    contactInfo: optionalText("contact_info"),
    sourceRow: nullableCoord("source_row") ?? undefined,
    sourceYear: nullableCoord("source_year") ?? undefined,
    sourceDateRaw: optionalText("source_date_raw"),
    latitude: nullableCoord("latitude"),
    longitude: nullableCoord("longitude"),
  };
  return event;
}

export async function readAlesyaPublishedEvents(): Promise<AppEvent[]> {
  try {
    if (!(await isPayloadDatabaseReachable())) return allEvents;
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
    const publicEvents = result.docs.map(publicEventFromDoc).filter((event): event is AppEvent => Boolean(event));
    return curateCalendarEvents(publicEvents);
  } catch (error) {
    console.warn("[Alesya CMS event knowledge] Falling back to verified events", error);
    return allEvents;
  }
}
