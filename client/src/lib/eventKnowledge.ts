import { allEvents, type AppEvent } from "@/landing/data/eventsData";
import type { Trip } from "@/store/tripsStore";
import { eventMatchesTripDateRange } from "@/lib/routeNearbySuggestions";

function tokens(value: string): string[] {
  return [...new Set(
    value
      .toLocaleLowerCase("ru")
      .split(/[^\p{L}\p{N}-]+/u)
      .filter((token) => token.length >= 3),
  )].slice(0, 20);
}

function eventSearchText(event: AppEvent): string {
  return [
    event.title,
    event.category,
    event.normalizedCategory,
    event.officialCategory,
    event.description,
    event.location,
    event.organizer,
    event.dateLabel,
    event.eventTime,
    event.contactInfo,
    event.researchNote,
    ...(event.aliases ?? []),
  ].filter(Boolean).join(" ").toLocaleLowerCase("ru");
}

function compactEvent(event: AppEvent): string {
  const coordinates =
    event.latitude != null && event.longitude != null
      ? `${event.latitude}, ${event.longitude}`
      : null;
  const contacts = [event.phone, event.email].filter(Boolean).join(", ");
  const sources = (event.sources ?? []).slice(0, 4).join(", ");

  return [
    `• ${event.title}`,
    event.edition ? `выпуск: ${event.edition}` : null,
    event.dateLabel ? `дата: ${event.dateLabel}` : null,
    event.eventTime ? `время: ${event.eventTime}` : null,
    event.location ? `место: ${event.location}` : null,
    coordinates ? `координаты: ${coordinates}` : null,
    event.category ? `категория: ${event.category}` : null,
    event.normalizedCategory ? `тип: ${event.normalizedCategory}` : null,
    event.price ? `цена: ${event.price}` : null,
    event.organizer ? `организатор: ${event.organizer}` : null,
    contacts ? `контакты: ${contacts}` : null,
    event.contactInfo ? `контактная заметка: ${event.contactInfo}` : null,
    event.description ? `описание: ${event.description.slice(0, 700)}` : null,
    event.verificationStatus ? `проверка: ${event.verificationStatus}` : null,
    event.researchNote
      ? `заметка исследования: ${event.researchNote.slice(0, 420)}`
      : null,
    event.link ? `основная ссылка: ${event.link}` : null,
    sources ? `источники: ${sources}` : null,
    `sourceYear: ${event.sourceYear ?? 2024}`,
  ].filter(Boolean).join(" | ");
}

export function buildEventKnowledgeForAlesya(
  trip: Trip,
  question = "",
): string {
  const qTokens = tokens(question);
  const start =
    trip.startDate
    ?? trip.creationState?.travelDates?.departureDate
    ?? trip.creationState?.travelDates?.startDate;
  const end =
    trip.endDate
    ?? trip.creationState?.travelDates?.returnDate
    ?? trip.creationState?.travelDates?.endDate
    ?? start;

  const normalizedQuestion = question.trim().toLocaleLowerCase("ru");
  const ranked = allEvents.map((event) => {
    const text = eventSearchText(event);
    const lexical = qTokens.reduce(
      (score, token) => score + (text.includes(token) ? 3 : 0),
      0,
    );
    const dateMatch = eventMatchesTripDateRange(event, start, end) ? 10 : 0;
    const exactTitle =
      normalizedQuestion && text.includes(normalizedQuestion) ? 12 : 0;
    const coordinateSignal =
      event.latitude != null && event.longitude != null ? 0.5 : 0;
    return {
      event,
      score: lexical + dateMatch + exactTitle + coordinateSignal,
    };
  });

  const hasSpecificQuery = qTokens.length > 0;
  const selected = ranked
    .filter((item) => item.score > (hasSpecificQuery ? 0 : 9))
    .sort(
      (left, right) =>
        right.score - left.score
        || (left.event.sourceIndex ?? 999) - (right.event.sourceIndex ?? 999),
    )
    .slice(0, 10)
    .map((item) => item.event);

  if (selected.length === 0 && hasSpecificQuery) {
    selected.push(
      ...ranked
        .filter((item) => item.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, 8)
        .map((item) => item.event),
    );
  }

  if (selected.length === 0) {
    return [
      "Календарь BELTRIP индексирует 179 исследованных событий.",
      "Исходные даты относятся прежде всего к историческому набору 2024 года.",
      "Не утверждай, что историческое событие состоится в новом году без отдельного подтверждения.",
    ].join(" ");
  }

  return [
    "СОБЫТИЯ BELTRIP: индекс содержит все 179 карточек.",
    "ВАЖНО: sourceYear показывает год подтверждённых данных; не переносить историческую дату на новый год автоматически.",
    ...selected.map(compactEvent),
  ].join("\n");
}
