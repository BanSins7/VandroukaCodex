/**
 * Catalog texts in the visitor's language. Names and descriptions are translated
 * in the database; cities, regions, opening hours and seasons are stored in
 * Russian and take their labels from the short dictionary next to the locales.
 */
import terms from "@/i18n/catalogTerms.json";

export type CatalogLanguage = "ru" | "be" | "en" | "zh";

type TermField = "city" | "region" | "workingHours" | "bestSeason";
type CatalogTextRow = {
  id: string;
  name?: string | null;
  displayName?: string | null;
  nameRu?: string | null;
  nameEn?: string | null;
  nameBe?: string | null;
  nameZh?: string | null;
  names?: Partial<Record<CatalogLanguage, string>> | null;
  description?: string | null;
  descriptions?: Partial<Record<CatalogLanguage, string>> | null;
  city?: string | null;
  region?: string | null;
  workingHours?: string | null;
  bestSeason?: string | null;
};

export function catalogLanguage(value: string | null | undefined): CatalogLanguage {
  const language = (value ?? "ru").toLowerCase();
  if (language.startsWith("be")) return "be";
  if (language.startsWith("en")) return "en";
  if (language.startsWith("zh")) return "zh";
  return "ru";
}

const normalize = (value: string | null | undefined) => String(value ?? "")
  .normalize("NFKC")
  .toLocaleLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim();

const labels = new Map(
  Object.entries(terms as Record<TermField, Record<string, Partial<Record<CatalogLanguage, string>>>>)
    .flatMap(([field, values]) => Object.entries(values).map(([value, translated]) => [`${field}:${normalize(value)}`, translated] as const)),
);

function termLabel(field: TermField, value: string, locale: string): string {
  const lang = catalogLanguage(locale);
  if (lang === "ru" || !value) return value;
  return labels.get(`${field}:${normalize(value)}`)?.[lang] || value;
}

export function catalogLocalizedName(place: CatalogTextRow, locale: string): string {
  const lang = catalogLanguage(locale);
  const russian = place.names?.ru || place.nameRu || place.name || "";
  if (lang === "ru") return russian || place.displayName || "";
  const explicit = place.names?.[lang] || (lang === "en" ? place.nameEn : lang === "be" ? place.nameBe : place.nameZh);
  return explicit || russian || place.displayName || "";
}

export function catalogLocalizedDescription(place: CatalogTextRow, locale: string): string {
  const lang = catalogLanguage(locale);
  const russian = place.descriptions?.ru || place.description || "";
  if (lang === "ru") return russian;
  return place.descriptions?.[lang] || russian;
}

export function catalogLocalizedMeta(place: CatalogTextRow, field: TermField, locale: string): string {
  return termLabel(field, place[field] || "", locale);
}

/** Location filters keep the canonical Russian value for the backend query. */
export function catalogLocalizedCityLabel(city: string, locale: string): string {
  return termLabel("city", city, locale);
}

/** Russian names of the cities whose translated name contains the search text. */
export function citiesMatchingTranslation(query: string, locale: string): string[] {
  const lang = catalogLanguage(locale);
  const needle = normalize(query);
  if (lang === "ru" || needle.length < 2) return [];
  return Object.entries(terms.city as Record<string, Partial<Record<CatalogLanguage, string>>>)
    .filter(([, translated]) => normalize(translated[lang]).includes(needle))
    .map(([city]) => city)
    .slice(0, 20);
}
