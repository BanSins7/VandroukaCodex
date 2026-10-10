import type { Article } from "@/landing/data/articles";
import {
  EVENT_CATEGORY_SOURCE,
  type AppEvent,
  type EventCategoryId,
} from "@/landing/data/eventsData";
import type { Place } from "@/landing/data/places";
import type { Attraction } from "@/constants/attractions";
import type { BlogPost } from "@/data/blogPosts";
import content from "./publicContent.json";
import { normalizeAppLocale, type AppLocale } from "./locales";
import { localizeVerifiedCalendarEvent, translateEventCategory } from "./eventLocalization179";

type TranslationMap = Record<string, Record<string, unknown>>;
type PublicContent = {
  articles: TranslationMap;
  events: TranslationMap;
  places: TranslationMap;
  blog: TranslationMap;
  blogSharedContent: string;
  attractions: TranslationMap;
};

const localizedContent = content as unknown as Record<AppLocale, PublicContent>;

function entry(
  section: keyof Omit<PublicContent, "blogSharedContent">,
  id: string,
  locale: string | null | undefined,
) {
  return localizedContent[normalizeAppLocale(locale)]?.[section]?.[id] ?? {};
}

export function localizeArticle(article: Article, locale?: string | null): Article {
  return { ...article, ...entry("articles", article.id, locale) } as Article;
}

export function localizeEvent(event: AppEvent, locale?: string | null): AppEvent {
  const withLegacyTranslation = { ...event, ...entry("events", event.id, locale) } as AppEvent;
  return localizeVerifiedCalendarEvent(withLegacyTranslation, locale);
}

export function localizedEventCategory(
  category: EventCategoryId,
  locale?: string | null,
): string {
  // Fixed, reviewed taxonomy: event identity must never depend on the 96 old
  // calendar IDs or on which historic event happens to use a category.
  return translateEventCategory(EVENT_CATEGORY_SOURCE[category], locale);
}

export function localizeLandingPlace(place: Place, locale?: string | null): Place {
  return { ...place, ...entry("places", place.id, locale) } as Place;
}

export function localizeBlogPost(post: BlogPost, locale?: string | null): BlogPost {
  const translated = entry("blog", post.id, locale);
  const selectedLocale = normalizeAppLocale(locale);
  return {
    ...post,
    ...translated,
    // Category is a stable application ID; its visible label comes from i18n.
    category: post.category,
    content: localizedContent[selectedLocale]?.blogSharedContent || post.content,
    author: {
      ...post.author,
      name: String(translated.authorName ?? post.author.name),
      role: String(translated.authorRole ?? post.author.role),
    },
  } as BlogPost;
}

export function localizeAttraction(
  attraction: Attraction,
  locale?: string | null,
): Attraction {
  const translated = entry("attractions", attraction.id, locale);
  return {
    ...attraction,
    ...translated,
    nameEn:
      normalizeAppLocale(locale) === "en"
        ? String(translated.name ?? attraction.nameEn)
        : attraction.nameEn,
  } as Attraction;
}

export function localizedCatalogFields(
  id: string | null | undefined,
  locale?: string | null,
) {
  if (!id) return {};
  const translated = entry("attractions", id, locale);
  return {
    ...(translated.name ? { name: String(translated.name) } : {}),
    ...(translated.description
      ? { description: String(translated.description) }
      : {}),
    ...(translated.city ? { city: String(translated.city) } : {}),
    ...(translated.region ? { region: String(translated.region) } : {}),
    ...(translated.country ? { country: String(translated.country) } : {}),
  };
}
