const FALLBACK_TIMEZONES = [
  "UTC",
  "Europe/Minsk",
  "Europe/Moscow",
  "Europe/Warsaw",
  "Europe/Vilnius",
  "Europe/Riga",
  "Europe/Tallinn",
  "Europe/Kyiv",
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/London",
  "Europe/Rome",
  "Europe/Madrid",
  "Europe/Istanbul",
  "Asia/Tbilisi",
  "Asia/Yerevan",
  "Asia/Almaty",
  "Asia/Tashkent",
  "Asia/Dubai",
  "Asia/Jerusalem",
  "Asia/Kolkata",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Pacific/Auckland",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Vancouver",
  "America/Mexico_City",
  "America/Sao_Paulo",
  "America/Argentina/Buenos_Aires",
  "Africa/Cairo",
  "Africa/Johannesburg",
] as const;

export function getTimezoneOptions(current?: string): string[] {
  let values: string[] = [];
  try {
    const intl = Intl as typeof Intl & {
      supportedValuesOf?: (key: "timeZone") => string[];
    };
    values = intl.supportedValuesOf?.("timeZone") ?? [];
  } catch {
    values = [];
  }

  const result = new Set<string>(values.length ? values : FALLBACK_TIMEZONES);
  result.add("UTC");
  if (current?.trim()) result.add(current.trim());
  return [...result].sort((a, b) => a.localeCompare(b));
}
