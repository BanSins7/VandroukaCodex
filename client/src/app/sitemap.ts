import type { MetadataRoute } from "next";
import { SUPPORTED_LOCALES } from "@/i18n/locales";
import { localizedUrl } from "@/lib/seo";
import { articles } from "@/landing/data/articles";
import { allEvents } from "@/landing/data/eventsData";

const ROUTES = [
  { path: "/", changeFrequency: "weekly" as const, priority: 1 },
  { path: "/about", changeFrequency: "monthly" as const, priority: 0.7 },
  { path: "/contacts", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/journal", changeFrequency: "weekly" as const, priority: 0.8 },
  { path: "/events", changeFrequency: "weekly" as const, priority: 0.8 },
  { path: "/blog", changeFrequency: "weekly" as const, priority: 0.7 },
  { path: "/catalog", changeFrequency: "weekly" as const, priority: 0.8 },
  { path: "/faq", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/tariffs", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/privacy", changeFrequency: "yearly" as const, priority: 0.3 },
  { path: "/terms", changeFrequency: "yearly" as const, priority: 0.3 },
  ...articles.map((article) => ({
    path: `/article/${article.id}`,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  })),
  ...allEvents.map((event) => ({
    path: `/event/${event.id}`,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  })),
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  return ROUTES.flatMap((route) =>
    SUPPORTED_LOCALES.map((locale) => ({
      url: localizedUrl(route.path, locale),
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: {
        languages: Object.fromEntries(
          SUPPORTED_LOCALES.map((alternateLocale) => [
            alternateLocale,
            localizedUrl(route.path, alternateLocale),
          ])
        ),
      },
    }))
  );
}
