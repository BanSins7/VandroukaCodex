const APP_LOCALES = ["ru", "en", "be", "zh"] as const;

function resolveLocale(lang?: string): string {
  const code = (lang ?? "ru").split("-")[0];
  return APP_LOCALES.includes(code as (typeof APP_LOCALES)[number]) ? code : "ru";
}

export function platformPageUrl(pathname: string, lang?: string): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `/${resolveLocale(lang)}${path}`;
}

export function platformAuthUrl(lang?: string): string {
  return platformPageUrl("/auth", lang);
}

export function platformPlannerUrl(lang?: string): string {
  return platformPageUrl("/planner", lang);
}
