/** Behaviour of the event calendar, of the public CMS event answer and of Alesya's event knowledge. */
import assert from "node:assert/strict";
import {
  allEvents,
  annualEventDateNotice,
  curateCalendarEvents,
  eventDateConfirmedForYear,
  eventsForCalendarSelectionAcrossYears as select,
  isAnnualSourceEvent,
  type AppEvent,
} from "../src/landing/data/eventsData";
import { researchedEvents } from "../src/landing/data/researchedEvents";
import { eventHasRouteCoordinates } from "../src/lib/calendarEventRoute";
import { alesyaEventsFromRows, publicEventsFromRows } from "../src/lib/cmsEventRows";
import {
  buildAnnualEventKnowledgeForAlesya,
  findAnnualEventMatches,
  needsAnnualEventKnowledge,
} from "../src/lib/eventKnowledge";

let passed = 0;
function test(name: string, run: () => void) {
  run();
  passed += 1;
  console.log(`PASS ${name}`);
}

const day = (year: number, month: number, date: number) => new Date(year, month - 1, date, 12);
const base = researchedEvents.find((event) => event.sourceIndex === 150)!;
assert.ok(base, "source record 150 is part of the calendar");
const variant = (values: Partial<AppEvent>): AppEvent => ({ ...base, ...values });

test("the calendar keeps 179 recurring source records with unique ids", () => {
  assert.equal(allEvents.length, 179);
  assert.equal(new Set(allEvents.map((event) => event.id)).size, 179);
  assert.equal(allEvents.filter(isAnnualSourceEvent).length, 179);
  assert.equal(isAnnualSourceEvent(variant({ sourceIndex: 180 })), false);
});
test("every record has a title, a category and an image of its own site", () => {
  for (const event of allEvents) {
    assert.ok(event.title.trim() && event.category.trim(), event.id);
    assert.match(event.image, /^\//, event.id);
  }
});
test("a 2024 date is not presented as a confirmed 2027 date", () => {
  assert.equal(eventDateConfirmedForYear(base, 2027), false);
  assert.equal(eventDateConfirmedForYear(base, 2024), true);
});
test("a past edition is offered for its season, never for an exact day", () => {
  for (const date of [1, 12, 28]) {
    const result = select([base], day(2027, 10, date));
    assert.equal(result.mode, "seasonal");
    assert.equal(result.events[0]?.sourceIndex, 150);
  }
});
test("a verified edition of the selected year keeps its exact date", () => {
  const edition = variant({ id: "edition-2027", eventDate: "2027-10-12", eventEndDate: null, sourceYear: 2027, sourceRow: 150, status: "published" });
  const result = select([base, edition], day(2027, 10, 12));
  assert.equal(result.mode, "day");
  assert.deepEqual(result.events.map((event) => event.id), ["edition-2027"]);
});
test("a confirmed edition replaces the seasonal record on other days", () => {
  const edition = variant({ id: "edition-2027", eventDate: "2027-10-19", eventEndDate: null, sourceYear: 2027, sourceRow: 150, status: "published" });
  const result = select([base, edition], day(2027, 10, 12));
  assert.equal(result.mode, "nearest");
  assert.equal(result.events[0]?.id, "edition-2027");
  assert.ok(!result.events.some((event) => event.id === base.id));
});
test("an event known only by month stays seasonal", () => {
  const monthOnly = variant({ id: "month", eventDate: null, eventEndDate: null, monthIndex: 3, sourceDateRaw: "апрель", dateLabel: "апрель" });
  const result = select([monthOnly], day(2031, 4, 9));
  assert.equal(result.mode, "seasonal");
  assert.equal(result.events[0]?.id, "month");
});
test("a festival across New Year appears in both months only", () => {
  const cross = variant({ id: "cross", eventDate: "2024-12-31", eventEndDate: "2025-01-02", sourceYear: 2024 });
  assert.equal(select([cross], day(2030, 12, 2)).mode, "seasonal");
  assert.equal(select([cross], day(2030, 1, 2)).mode, "seasonal");
  assert.equal(select([cross], day(2030, 2, 2)).events.length, 0);
});
test("a one-off published event is not repeated in later years", () => {
  const oneOff = variant({ id: "one-off", sourceIndex: undefined, sourceRow: undefined, sourceYear: 2024, eventDate: "2024-10-12", status: "published" });
  assert.equal(select([oneOff], day(2027, 10, 12)).events.length, 0);
});
test("the category filter and the limit apply", () => {
  const events = [base, variant({ id: "another", sourceIndex: 151, sourceRow: 151, category: "СПОРТИВНЫЙ" })];
  assert.equal(select(events, day(2027, 10, 2), [], 1).events.length, 1);
  assert.equal(select(events, day(2027, 10, 2), ["heritage"]).events.length, 1);
});
test("the unconfirmed-date notice exists in four languages", () => {
  const notices = ["ru", "en", "be", "zh"].map(annualEventDateNotice);
  assert.equal(new Set(notices).size, 4);
  for (const notice of notices) assert.ok(notice.length > 8);
});
test("only points inside Belarus can become route stops", () => {
  assert.equal(eventHasRouteCoordinates(variant({ latitude: 53.9, longitude: 27.56 })), true);
  assert.equal(eventHasRouteCoordinates(variant({ latitude: 0, longitude: 0 })), false);
  assert.equal(eventHasRouteCoordinates(variant({ latitude: null, longitude: null })), false);
});

test("an edited CMS record replaces its source record, an old import does not", () => {
  const edited = variant({ id: "cms-2024-150", title: "Редакционное название", description: "Описание от редактора", sourceYear: 2024, sourceRow: 150, status: "published", verificationStatus: "verified" });
  const merged = curateCalendarEvents([edited]);
  assert.equal(merged.length, 179);
  assert.equal(merged.find((event) => event.sourceIndex === 150)?.title, edited.title);
  assert.equal(merged.find((event) => event.sourceIndex === 150)?.id, base.id);

  const imported = variant({ ...edited, title: "Старое название", description: "Устарело", image: "/old.webp", status: "archived", verificationStatus: "historical" });
  const kept = curateCalendarEvents([imported]).find((event) => event.sourceIndex === 150)!;
  const original = allEvents.find((event) => event.sourceIndex === 150)!;
  assert.equal(kept.description, original.description);
  assert.equal(kept.image, original.image);
});

const row = (slug: string, status: string, verification: string, extra: Record<string, unknown> = {}) => ({
  id: slug, slug, title: `Event ${slug}`, description: "Text", category: "СОБЫТИЙНЫЙ", status,
  verification_status: verification, image: "/events-all/event-150.jpg", event_date: "2024-10-12",
  longitude: null, latitude: null, ...extra,
});
const rows = [
  row("published", "published", "verified", { source_year: 2024, source_row: 150, link: "javascript:alert(1)" }),
  row("draft", "draft", "verified"),
  row("unknown-status", "scheduled", "verified"),
  row("unchecked", "published", "needs-review"),
  row("legacy", "archived", "historical"),
  row("archived-reviewed", "archived", "verified"),
  row("archived-unchecked", "archived", "needs-review"),
];
test("the public answer holds verified and historical records, no drafts", () => {
  assert.deepEqual(publicEventsFromRows(rows).map((event) => event.id), ["published", "legacy", "archived-reviewed"]);
});
test("missing coordinates stay empty and unsafe links are dropped", () => {
  const event = publicEventsFromRows(rows)[0]!;
  assert.equal(event.latitude, null);
  assert.equal(event.longitude, null);
  assert.equal(event.link, "");
  assert.equal(event.sourceRow, 150);
  assert.equal(event.sourceYear, 2024);
});
test("Alesya reads the same publication state on top of the 179 records", () => {
  const events = alesyaEventsFromRows([
    row("glusha", "published", "verified", { title: "Глушанский хуторок, редакция", description: "Проверенный новый текст", source_year: 2024, source_row: 150 }),
    row("new", "published", "verified", { title: "Фестиваль нового огня", event_date: "2027-08-14", source_year: 2027 }),
    row("secret", "draft", "verified", { title: "Секретный черновик" }),
    row("raw", "published", "needs-review", { title: "Непроверенное событие" }),
  ]);
  assert.equal(events.length, 180);
  assert.equal(events.find((event: AppEvent) => event.sourceIndex === 150)?.description, "Проверенный новый текст");
  assert.ok(!events.some((event) => /Секретный|Непроверенное/.test(event.title)));
  assert.ok(needsAnnualEventKnowledge("Фестиваль нового огня", events));
  assert.equal(findAnnualEventMatches("Фестиваль нового огня", { events })[0]?.event.id, "new");
});
test("Alesya names the year of the known edition", () => {
  const text = buildAnnualEventKnowledgeForAlesya("Глушанский хуторок", { startDate: "2027-10-01", endDate: "2027-10-31" });
  assert.match(text, /2024/);
  assert.doesNotMatch(text, /подтверждённая дата выпуска 2027/);
});

console.log(`Events: ${passed} checks passed`);
