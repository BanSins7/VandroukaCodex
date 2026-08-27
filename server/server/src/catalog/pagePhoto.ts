import { probeCatalogPhotoFromUrl } from "./photos.js";
import { validatePublicRemoteUrl } from "./contracts.js";

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x2F;/gi, "/");
}

function absoluteUrl(raw: string, base: URL): string | null {
  const clean = decodeHtml(raw.trim());
  if (!clean || clean.startsWith("data:")) return null;
  try {
    const url = validatePublicRemoteUrl(new URL(clean, base).toString());
    return url.toString();
  } catch {
    return null;
  }
}

export async function discoverPageImageUrls(pageUrl: string): Promise<string[]> {
  const base = validatePublicRemoteUrl(pageUrl);
  const response = await fetch(base, {
    redirect: "follow",
    headers: {
      "user-agent": "VandroukaContentFix/10.0",
      accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} while reading ${pageUrl}`);
  const html = await response.text();
  const prioritized: string[] = [];
  const fallback: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string, priority: boolean) => {
    const url = absoluteUrl(raw, base);
    if (!url || seen.has(url)) return;
    seen.add(url);
    (priority ? prioritized : fallback).push(url);
  };

  for (const match of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]+content=["']([^"']+)["'][^>]*>/gi)) {
    add(match[1]!, true);
  }
  for (const match of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi)) {
    add(match[1]!, true);
  }
  for (const match of html.matchAll(/<link[^>]+rel=["'](?:image_src|preload)["'][^>]+href=["']([^"']+)["'][^>]*>/gi)) {
    add(match[1]!, true);
  }
  for (const match of html.matchAll(/<(?:img|source)[^>]+(?:data-original|data-src|data-lazy-src|src)=["']([^"']+)["'][^>]*>/gi)) {
    add(match[1]!, false);
  }
  for (const match of html.matchAll(/(?:https?:)?\\?\/\\?\/[^"'<>\\s]+?\.(?:jpe?g|png|webp)(?:\?[^"'<>\\s]*)?/gi)) {
    add(match[0]!.replace(/\\\//g, "/"), false);
  }

  return [...prioritized, ...fallback].slice(0, 80);
}

export async function resolvePublishablePagePhoto(pageUrl: string): Promise<{
  imageUrl: string;
  width: number;
  height: number;
}> {
  const candidates = await discoverPageImageUrls(pageUrl);
  const failures: string[] = [];
  for (const imageUrl of candidates) {
    try {
      const probe = await probeCatalogPhotoFromUrl(imageUrl);
      if (probe.width >= 1200 && probe.height >= 675) {
        return { imageUrl, width: probe.width, height: probe.height };
      }
      failures.push(`${probe.width}x${probe.height} ${imageUrl}`);
    } catch (error) {
      failures.push(`${error instanceof Error ? error.message : String(error)} ${imageUrl}`);
    }
  }
  throw new Error(`No >=1200x675 object photo found on ${pageUrl}. Checked ${candidates.length} candidates. ${failures.slice(0, 5).join("; ")}`);
}
