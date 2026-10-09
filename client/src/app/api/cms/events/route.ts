import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { isPayloadDatabaseReachable } from "../payloadDatabase";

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

function toEvent(doc: unknown) {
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
        events: result.docs.map(toEvent).filter((event) => event.status === "published"
          ? event.verificationStatus === "verified"
          : event.status === "archived"
            && (event.verificationStatus === "verified" || event.verificationStatus === "historical")),
        available: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[api/cms/events]", error);
    return NextResponse.json({ events: [], available: false }, { status: 200 });
  }
}
