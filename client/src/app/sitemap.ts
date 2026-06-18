import type { MetadataRoute } from "next";
import { SUPPORTED_LOCALES } from "@/i18n/locales";
import { localizedUrl } from "@/lib/seo";

const ROUTES = [
  { path: "/", changeFrequency: "weekly" as const, priority: 1 },
  { path: "/about", changeFrequency: "monthly" as const, priority: 0.7 },
  { path: "/contacts", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/auth", changeFrequency: "monthly" as const, priority: 0.5 },
  { path: "/dashboard/blog", changeFrequency: "weekly" as const, priority: 0.5 },
  { path: "/privacy", changeFrequency: "yearly" as const, priority: 0.3 },
  { path: "/terms", changeFrequency: "yearly" as const, priority: 0.3 },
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
