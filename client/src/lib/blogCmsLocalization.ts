import { createHash } from "node:crypto";
import type { AppLocale } from "@/i18n/locales";

export type BlogLocalizedText = {
  title: string;
  excerpt: string;
  content: string;
  tags?: string;
  authorRole?: string;
  sourceDigest: string;
};

export type BlogSource = {
  title: string;
  excerpt: string;
  content: string;
  tags: string;
  author_role: string;
};

/** Digest protects translated material from quietly going stale after source edits. */
export function blogSourceDigest(source: BlogSource): string {
  return createHash("sha256")
    .update(JSON.stringify([
      source.title, source.excerpt, source.content, source.tags, source.author_role,
    ]))
    .digest("hex");
}

/** The editor approves complete translations. Never auto-translate somebody else's post. */
export function publishedBlogText(
  source: BlogSource,
  sourceLocale: AppLocale,
  requestedLocale: AppLocale,
  translations: unknown,
): BlogSource | null {
  if (requestedLocale === sourceLocale) return source;
  if (!translations || typeof translations !== "object" || Array.isArray(translations)) return null;
  const candidate = (translations as Record<string, unknown>)[requestedLocale];
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const fields = candidate as Partial<BlogLocalizedText>;
  if (
    typeof fields.title !== "string" || !fields.title.trim() ||
    typeof fields.excerpt !== "string" || !fields.excerpt.trim() ||
    typeof fields.content !== "string" || !fields.content.trim() ||
    fields.sourceDigest !== blogSourceDigest(source)
  ) return null;
  return {
    title: fields.title.trim(),
    excerpt: fields.excerpt.trim(),
    content: fields.content.trim(),
    tags: typeof fields.tags === "string" ? fields.tags : "",
    author_role: typeof fields.authorRole === "string" && fields.authorRole.trim() ? fields.authorRole.trim() : "BELTRIP",
  };
}
