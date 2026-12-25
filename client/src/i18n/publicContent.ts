/**
 * Articles, landing places and blog posts in the visitor's language. Put
 * withMessages("articles", …) around the component that renders the result.
 */
import type { Article } from "@/landing/data/articles";
import type { Place } from "@/landing/data/places";
import type { BlogPost } from "@/data/blogPosts";
import { normalizeAppLocale } from "./locales";
import { bundledMessages } from "./messages";

type Texts = Record<string, Record<string, unknown>>;
type PublicContent = {
  articles: Texts;
  places: Texts;
  blog: Texts;
  blogSharedContent: string;
};

function publicContent(locale: string | null | undefined): PublicContent | undefined {
  return bundledMessages(normalizeAppLocale(locale), "articles") as PublicContent | undefined;
}

export function localizeArticle(article: Article, locale?: string | null): Article {
  return { ...article, ...publicContent(locale)?.articles[article.id] } as Article;
}

export function localizeLandingPlace(place: Place, locale?: string | null): Place {
  return { ...place, ...publicContent(locale)?.places[place.id] } as Place;
}

export function localizeBlogPost(post: BlogPost, locale?: string | null): BlogPost {
  const content = publicContent(locale);
  const translated = content?.blog[post.id] ?? {};
  return {
    ...post,
    ...translated,
    // Category is a stable application ID; its visible label comes from i18n.
    category: post.category,
    content: content?.blogSharedContent || post.content,
    author: {
      ...post.author,
      name: String(translated.authorName ?? post.author.name),
      role: String(translated.authorRole ?? post.author.role),
    },
  } as BlogPost;
}
