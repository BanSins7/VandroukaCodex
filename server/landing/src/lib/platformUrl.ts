const APP_LOCALES = ["ru", "en", "be", "zh"] as const;

function resolveLocale(lang?: string): string {
  const code = (lang ?? "ru").split("-")[0];
  return APP_LOCALES.includes(code as (typeof APP_LOCALES)[number]) ? code : "ru";
}

/** Platform auth on the same host; Next.js expects /{locale}/auth. */
export function platformAuthUrl(lang?: string): string {
  return `/${resolveLocale(lang)}/auth`;
}
