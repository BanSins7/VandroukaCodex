const APP_LOCALES = ["ru", "en", "be", "zh"] as const;

function resolveLocale(lang?: string): string {
  const code = (lang ?? "ru").split("-")[0];
  return APP_LOCALES.includes(code as (typeof APP_LOCALES)[number]) ? code : "ru";
}

export function platformPageUrl(pathname: string, lang?: string): string {
  const cleanPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const path = `/${resolveLocale(lang)}${cleanPath}`;
  const configuredOrigin = (
    import.meta.env.VITE_PLATFORM_ORIGIN
    ?? import.meta.env.VITE_PLATFORM_URL
  )?.trim().replace(/\/$/, "");
  if (configuredOrigin) return `${configuredOrigin}${path}`;

  // In production Nginx routes locale-prefixed pages to Next.js on the same host.
  // Local Express serves the landing on :4000 while Next.js runs on :3000.
  if (typeof window !== "undefined" && window.location.port === "4000") {
    return `${window.location.protocol}//${window.location.hostname}:3000${path}`;
  }

  return path;
}

/** Platform auth on the same host; Next.js expects /{locale}/auth. */
export function platformAuthUrl(lang?: string): string {
  return platformPageUrl("/auth", lang);
}

export function platformPlannerUrl(lang?: string): string {
  return platformPageUrl("/planner", lang);
}
