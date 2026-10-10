/**
 * Localize the original 420 public catalog records without overwriting
 * translations edited in PostgreSQL. Only use the legacy dictionary when
 * the current Russian source still matches that dictionary's original text.
 */
import content from "@/i18n/publicContent.json";

export type CatalogLanguage = "ru" | "be" | "en" | "zh";

type LocalizedFields = { name?: string; description?: string; city?: string; region?: string; workingHours?: string; bestSeason?: string };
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

const translations = content as Record<CatalogLanguage, { attractions: Record<string, LocalizedFields> }>;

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

const differs = (value: string | null | undefined, original: string) => Boolean(value?.trim() && normalize(value) !== normalize(original));

function canonicalTranslation(place: CatalogTextRow, lang: CatalogLanguage): { source?: LocalizedFields; localized?: LocalizedFields } {
  const source = translations.ru.attractions[place.id];
  if (!source?.name) return {};
  // If an editor has changed the Russian name, an old static translation is stale.
  const actual = place.names?.ru || place.nameRu || place.name || "";
  if (normalize(actual) !== normalize(source.name)) return {};
  return { source, localized: translations[lang].attractions[place.id] };
}

export function catalogLocalizedName(place: CatalogTextRow, locale: string): string {
  const lang = catalogLanguage(locale);
  const russian = place.names?.ru || place.nameRu || place.name || "";
  if (lang === "ru") return russian || place.displayName || "";
  const explicit = place.names?.[lang] || (lang === "en" ? place.nameEn : lang === "be" ? place.nameBe : place.nameZh);
  if (differs(explicit, russian)) return String(explicit);
  const { localized } = canonicalTranslation(place, lang);
  return localized?.name || explicit || russian || place.displayName || "";
}

export function catalogLocalizedDescription(place: CatalogTextRow, locale: string): string {
  const lang = catalogLanguage(locale);
  const russian = place.descriptions?.ru || place.description || "";
  if (lang === "ru") return russian;
  const explicit = place.descriptions?.[lang];
  if (differs(explicit, russian)) return String(explicit);
  const { source, localized } = canonicalTranslation(place, lang);
  // A description modified by an editor must not silently become the old text.
  if (source?.description && normalize(source.description) === normalize(russian) && localized?.description) {
    return localized.description;
  }
  return explicit || russian;
}

export function catalogLocalizedMeta(place: CatalogTextRow, field: "city" | "region" | "workingHours" | "bestSeason", locale: string): string {
  const original = place[field] || "";
  const lang = catalogLanguage(locale);
  if (lang === "ru" || !original) return original;
  const { source, localized } = canonicalTranslation(place, lang);
  if (source?.[field] && localized?.[field] && normalize(source[field]) === normalize(original)) {
    return localized[field];
  }
  return original;
}

// Location filters keep their canonical Russian value for the backend query.
const translatedCities = new Map<CatalogLanguage, Map<string, string>>();
export function catalogLocalizedCityLabel(city: string, locale: string): string {
  const lang = catalogLanguage(locale);
  if (lang === "ru") return city;
  let map = translatedCities.get(lang);
  if (!map) {
    map = new Map();
    for (const [id, original] of Object.entries(translations.ru.attractions)) {
      const localized = translations[lang].attractions[id];
      if (original.city && localized?.city && !map.has(normalize(original.city))) {
        map.set(normalize(original.city), localized.city);
      }
    }
    translatedCities.set(lang, map);
  }
  return map.get(normalize(city)) || city;
}

/** Search in published catalog is still performed by the backend. The set below
 * only extends the text predicate with canonical IDs whose translated text matches.
 * Pagination, price, photo, category and publication predicates remain on server.
 */
export function matchingCatalogTranslatedIds(query: string, locale: string, limit = 50): string[] {
  const lang = catalogLanguage(locale);
  const needle = normalize(query);
  if (lang === "ru" || needle.length < 2) return [];
  const scored: { id: string; score: number }[] = [];
  for (const [id, translated] of Object.entries(translations[lang].attractions)) {
    if (!translations.ru.attractions[id]?.name) continue;
    const name = normalize(translated.name);
    const description = normalize(translated.description);
    const city = normalize(translated.city);
    if (!name.includes(needle) && !description.includes(needle) && !city.includes(needle)) continue;
    scored.push({ id, score: name === needle ? 0 : name.startsWith(needle) ? 1 : name.includes(needle) ? 2 : city.includes(needle) ? 3 : 4 });
  }
  return scored.sort((a, b) => a.score - b.score || a.id.localeCompare(b.id)).slice(0, Math.min(60, Math.max(1, limit))).map((entry) => entry.id);
}
