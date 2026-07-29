import content from "../data/localizedContent.json";
import type { Article } from "../data/articles";
import {
  EVENT_CATEGORY_SOURCE,
  type AppEvent,
  type EventCategoryId,
} from "../data/eventsData";
import type { Place } from "../data/places";
import { normalizeLocale, type AppLocale } from "./locale";

type ArticleTranslation = Pick<Article, "tag" | "title" | "content">;
type EventTranslation = Pick<AppEvent, "title" | "category" | "description" | "location" | "price">;
type PlaceTranslation = Pick<Place, "title" | "shortDescription" | "content">;

type LocalizedContent = Record<AppLocale, {
  articles: Record<string, ArticleTranslation>;
  events: Record<string, EventTranslation>;
  places: Record<string, PlaceTranslation>;
}>;

const localized = content as LocalizedContent;

export function localizedArticle(article: Article, locale?: string): Article {
  const translation = localized[normalizeLocale(locale)]?.articles?.[article.id];
  return translation ? { ...article, ...translation } : article;
}

export function localizedEvent(event: AppEvent, locale?: string): AppEvent {
  const translation = localized[normalizeLocale(locale)]?.events?.[event.id];
  return translation ? { ...event, ...translation } : event;
}

export function localizedPlace(place: Place, locale?: string): Place {
  const translation = localized[normalizeLocale(locale)]?.places?.[place.id];
  return translation ? { ...place, ...translation } : place;
}

export function localizedEventCategory(category: EventCategoryId, locale?: string): string {
  const language = localized[normalizeLocale(locale)];
  const sourceCategory = EVENT_CATEGORY_SOURCE[category];
  const matchingId = Object.keys(localized.ru.events).find(
    (id) => localized.ru.events[id]?.category === sourceCategory,
  );
  return matchingId
    ? language.events[matchingId]?.category ?? sourceCategory
    : sourceCategory;
}
