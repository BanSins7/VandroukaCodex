import type { ProfileRow } from "./types.js";

export function profileFieldsFromRow(row: ProfileRow) {
  const stored = row.profile_json ?? {};
  return {
    name: row.name?.trim() ?? "",
    homeCity: typeof stored.homeCity === "string" ? stored.homeCity.trim() : "",
    language: typeof stored.language === "string" ? stored.language.trim() : "",
    timezone: typeof stored.timezone === "string" ? stored.timezone.trim() : "",
  };
}

export function hasRequiredProfileFields(row: ProfileRow): boolean {
  const fields = profileFieldsFromRow(row);
  return Boolean(fields.name && fields.homeCity && fields.language && fields.timezone);
}

export function isProfileSetupComplete(row: ProfileRow): boolean {
  if (row.profile_complete) return true;
  return hasRequiredProfileFields(row);
}
