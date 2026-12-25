import { curateCalendarEvents, type AppEvent } from "@/landing/data/eventsData";
import { researchedEvents } from "@/landing/data/researchedEvents";

/**
 * Turns `events` rows of the CMS into the records the public calendar and Alesya may see.
 * Both readers share one rule: a published event must be verified, an archived one must be verified
 * or historical, and a draft never leaves the CMS. Pure functions, so the rule is covered by tests.
 */
type Row = Record<string, unknown>;

function getText(value: unknown) {
  return typeof value === "string" ? value : "";
}

function getNullableText(value: unknown) {
  const text = getText(value).trim();
  return text || null;
}

function getNullableNumber(value: unknown) {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function getId(row: Row) {
  return String(row.slug || row.id || "");
}

function toPublicEvent(doc: unknown) {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};
  const eventDate = getNullableText(row.event_date);
  const calendarMonth = eventDate?.match(/^\d{4}-(\d{2})-/)?.[1];
  const parsedMonth = calendarMonth ? Number(calendarMonth) - 1 : Number.NaN;
  const derivedMonth = Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11
    ? parsedMonth
    : Number(row.month_index ?? 0);
  const rawLink = getText(row.link).trim();
  // Never reinterpret draft/unknown statuses as published, even when the
  // database filter is changed or a malformed row reaches this serializer.
  const rawStatus = getText(row.status);
  const status = rawStatus === "published" ? "published" : rawStatus === "archived" ? "archived" : "draft";
  const verificationStatus = getText(row.verification_status);

  return {
    id: getId(row),
    title: getText(row.title),
    category: getText(row.category),
    description: getText(row.description),
    image: getText(row.image),
    location: getText(row.location),
    price: getText(row.price),
    monthIndex: derivedMonth,
    eventDate,
    eventEndDate: getNullableText(row.event_end_date),
    dateLabel: getText(row.date_label),
    link: /^https?:\/\//i.test(rawLink) ? rawLink : "",
    status,
    verificationStatus: ["verified", "historical"].includes(verificationStatus) ? verificationStatus : "needs-review",
    organizer: getText(row.organizer),
    phone: getText(row.phone),
    email: getText(row.email),
    contactInfo: getText(row.contact_info),
    sourceRow: getNullableNumber(row.source_row),
    sourceYear: getNullableNumber(row.source_year),
    sourceDateRaw: getText(row.source_date_raw),
    latitude: getNullableNumber(row.latitude),
    longitude: getNullableNumber(row.longitude),
  };
}

/** Events of the public `/api/cms/events` answer. */
export function publicEventsFromRows(rows: unknown[]) {
  return rows.map(toPublicEvent).filter((event) => event.status === "published"
    ? event.verificationStatus === "verified"
    : event.status === "archived"
      && (event.verificationStatus === "verified" || event.verificationStatus === "historical"));
}

function toAlesyaEvent(value: unknown): AppEvent | null {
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

/** Verified events for Alesya: the CMS publication state laid over the 179 researched records. */
export function alesyaEventsFromRows(rows: unknown[]): AppEvent[] {
  const events = rows.map(toAlesyaEvent).filter((event): event is AppEvent => Boolean(event));
  return curateCalendarEvents(events, researchedEvents);
}
