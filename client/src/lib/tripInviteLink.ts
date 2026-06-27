import {
  DEFAULT_LOCALE,
  getLocaleFromPath,
  withLocale,
  type AppLocale,
} from "@/i18n/locales";

/** Build a locale-aware join URL for sharing a trip invite. */
export function buildTripJoinLink(
  tripId: string,
  token?: string | null,
  locale?: AppLocale
): string {
  const base =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

  const resolvedLocale =
    locale ??
    (typeof window !== "undefined"
      ? getLocaleFromPath(window.location.pathname) ?? DEFAULT_LOCALE
      : DEFAULT_LOCALE);

  const key = token ?? tripId;
  const path = withLocale(`/join?token=${encodeURIComponent(key)}`, resolvedLocale);
  return `${base}${path}`;
}
