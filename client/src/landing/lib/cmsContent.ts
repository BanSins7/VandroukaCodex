import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeAppLocale } from "@/i18n/locales";
import type { Article } from "../data/articles";
import { curateCalendarEvents, type AppEvent } from "../data/eventsData";

type BlogPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  coverImage: string;
};

function postToArticle(post: BlogPost): Article {
  const content = String(post.content || "")
    .split(/\n{2,}/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => text.startsWith("## ")
      ? { type: "header" as const, text: text.slice(3).trim() }
      : { type: "paragraph" as const, text });

  return {
    id: post.slug || post.id,
    tag: post.category || post.tags?.[0] || "Журнал",
    title: post.title,
    image: post.coverImage,
    content: content.length ? content : [{ type: "paragraph", text: post.excerpt }],
  };
}

export function useCmsEvents(fallback: AppEvent[]) {
  const [events, setEvents] = useState<AppEvent[]>(fallback);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/cms/events", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (payload?.available === true && Array.isArray(payload.events)) setEvents(curateCalendarEvents(payload.events));
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") console.warn("[landing/events] CMS fallback", error);
      });
    return () => controller.abort();
  }, []);

  return events;
}

export function useCmsArticles(fallback: Article[]) {
  const { i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.resolvedLanguage ?? i18n.language);
  const [state, setState] = useState<{ locale: string; articles: Article[] } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    fetch(`/api/blog/posts?locale=${locale}`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (Array.isArray(payload?.posts) && payload.posts.length > 0) {
          setState({ locale, articles: payload.posts.map((post: BlogPost) => postToArticle(post)) });
        }
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") console.warn("[landing/journal] CMS fallback", error);
      });
    return () => controller.abort();
  }, [fallback, locale]);

  return state?.locale === locale ? state.articles : fallback;
}
