import { query } from "../db.js";
import { geocodeSearch } from "../lib/geocoder.js";
import type { WebSnippet } from "./webSearch.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const VALIDATOR_MODEL =
  process.env.OPENROUTER_MODEL_VALIDATE?.trim() || "google/gemini-2.5-flash";

const BELARUS_BBOX = {
  minLat: 51.0,
  maxLat: 56.3,
  minLng: 23.0,
  maxLng: 32.9,
};

const MIN_CONFIDENCE = 0.7;
const MIN_SOURCES = 2;

export interface DiscoveredPoi {
  id: string;
  name: string;
  nameEn: string | null;
  city: string | null;
  region: string | null;
  category: string;
  description: string;
  lat: number;
  lng: number;
  sources: string[];
  confidence: number;
}

function inBelarus(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BELARUS_BBOX.minLat &&
    lat <= BELARUS_BBOX.maxLat &&
    lng >= BELARUS_BBOX.minLng &&
    lng <= BELARUS_BBOX.maxLng
  );
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ё/g, "е")
    .replace(/[^\w\u0400-\u04ff]+/g, "-")
    .replace(/(^-+|-+$)/g, "")
    .slice(0, 80);
}

/**
 * Asks the validator LLM to extract Belarus POIs from web snippets.
 * Strict JSON output with confidence + sources for each candidate.
 */
async function extractPoisFromSnippets(
  userQuery: string,
  snippets: WebSnippet[]
): Promise<DiscoveredPoi[]> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey || !snippets.length) return [];

  const snippetText = snippets
    .map(
      (s, i) =>
        `[${i + 1}] ${s.title}\nURL: ${s.url ?? "—"}\n${s.content.slice(0, 800)}`
    )
    .join("\n\n");

  const systemPrompt = `Ты строгий валидатор туристических локаций Беларуси (достопримечательности, отели, рестораны). Из приведённых веб-сниппетов извлеки реальные локации, физически расположенные в Беларуси. Жёсткие правила:
- Только локации внутри Беларуси. Локации Польши, России, Литвы, Украины — игнорируй (даже если в сниппете). Например, если "Гостиница Полесье" есть и в Москве, и в Беларуси — извлекай ТОЛЬКО беларусский вариант с конкретным адресом в РБ.
- Локация должна упоминаться минимум в 2 разных сниппетах (по разным URL).
- Координаты: если в сниппетах есть точные lat/lng — используй их; если нет — оставь lat и lng равными null (мы догеокодируем). НЕ ВЫДУМЫВАЙ координаты.
- city и country обязательны для отелей/ресторанов, чтобы можно было геокодировать.
- Категории: castle, museum, nature, palace, fortress, church, hotel, restaurant, cafe, estate, park, attraction.
- Возвращай СТРОГО JSON-массив, без markdown, без префиксов.

Формат (примеры):
[
  {"name":"Мирский замок","nameEn":"Mir Castle","city":"Мир","region":"Гродненская обл.","country":"Belarus","category":"castle","description":"Средневековый замок XVI века","lat":53.4514,"lng":26.4724,"sources":["url1","url2"],"confidence":0.95},
  {"name":"Гостиница «Полесье»","nameEn":"Polesye Hotel","city":"Туров","region":"Гомельская обл.","country":"Belarus","category":"hotel","description":"Плавучая гостиница на реке Припять","lat":null,"lng":null,"sources":["url1","url2"],"confidence":0.85}
]

Если ничего валидного — верни [].`;

  try {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": process.env.FRONTEND_URL ?? "http://localhost:3000",
        "X-Title": "Vandrouka POI Validator",
      },
      body: JSON.stringify({
        model: VALIDATOR_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Запрос пользователя: "${userQuery}"\n\nСниппеты:\n${snippetText}`,
          },
        ],
        temperature: 0.1,
        max_tokens: 1500,
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      console.warn("[rag] POI validator HTTP error:", res.status);
      return [];
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]) as Array<{
      name?: string;
      nameEn?: string | null;
      city?: string | null;
      region?: string | null;
      country?: string | null;
      category?: string;
      description?: string;
      lat?: number | null;
      lng?: number | null;
      sources?: string[];
      confidence?: number;
    }>;

    return parsed
      .filter(
        (p) =>
          typeof p.name === "string" &&
          Array.isArray(p.sources) &&
          typeof p.confidence === "number"
      )
      .map((p) => ({
        id: slugify(p.name!) + "-ai",
        name: p.name!,
        nameEn: p.nameEn ?? null,
        city: p.city ?? null,
        region: p.region ?? null,
        category: (p.category ?? "attraction").toLowerCase(),
        description: (p.description ?? "").slice(0, 500),
        lat: typeof p.lat === "number" ? p.lat : NaN,
        lng: typeof p.lng === "number" ? p.lng : NaN,
        sources: (p.sources ?? []).filter((u) => typeof u === "string"),
        confidence: p.confidence!,
      }));
  } catch (err) {
    console.warn("[rag] POI validator failed:", err);
    return [];
  }
}

function passesPreGeocodeChecks(poi: DiscoveredPoi): boolean {
  if (poi.sources.length < MIN_SOURCES) return false;
  if (poi.confidence < MIN_CONFIDENCE) return false;
  if (!poi.name || poi.name.length < 3) return false;
  return true;
}

/**
 * If LLM didn't provide valid Belarus coords, try Nominatim with name + city.
 * Returns updated POI with valid coords, or null if geocoding failed / outside RB.
 */
async function ensureBelarusCoords(poi: DiscoveredPoi): Promise<DiscoveredPoi | null> {
  if (inBelarus(poi.lat, poi.lng)) return poi;

  const queryParts = [poi.name, poi.city, "Беларусь"].filter(Boolean);
  const result = await geocodeSearch(queryParts.join(", "), {
    expectedCity: poi.city ?? undefined,
  });
  if (!result.hit) return null;
  const { lat, lon } = result.hit;
  if (!inBelarus(lat, lon)) return null;
  return { ...poi, lat, lng: lon };
}

async function insertPoi(poi: DiscoveredPoi): Promise<boolean> {
  try {
    await query(
      `INSERT INTO location_catalog (
         id, name_key, name, description_key, description, category, rating,
         price, duration, image, lat, lng, is_active,
         city, region, source_category, entry_fee, working_hours, best_season,
         name_ru, name_en, name_be, name_zh
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,
         $13,$14,$15,$16,$17,$18,$19,$20,$21,$22
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        poi.id,
        `catalog.${poi.id}.name`,
        poi.name,
        `catalog.${poi.id}.desc`,
        poi.description || poi.name,
        poi.category,
        4.0,
        "Уточняется",
        "1–2 часа",
        "",
        poi.lat,
        poi.lng,
        poi.city,
        poi.region,
        "ai_enriched",
        null,
        null,
        null,
        poi.name,
        poi.nameEn,
        poi.name,
        poi.name,
      ]
    );
    return true;
  } catch (err) {
    console.warn("[rag] POI insert failed for", poi.id, err);
    return false;
  }
}

/**
 * Pipeline: extract candidates from snippets → hard-checks → insert → return inserted POIs.
 * Returns POIs that were successfully validated AND inserted (or already existed).
 */
export async function enrichCatalogFromSnippets(
  userQuery: string,
  snippets: WebSnippet[]
): Promise<DiscoveredPoi[]> {
  if (!snippets.length) return [];

  const candidates = await extractPoisFromSnippets(userQuery, snippets);
  if (!candidates.length) return [];

  const preChecked = candidates.filter(passesPreGeocodeChecks);
  if (!preChecked.length) {
    console.log(
      `[rag] POI enrichment: ${candidates.length} candidates, 0 passed pre-geocode checks`
    );
    return [];
  }

  // For each candidate, ensure Belarus coords (LLM-provided or via Nominatim).
  const geocoded: DiscoveredPoi[] = [];
  for (const poi of preChecked) {
    const located = await ensureBelarusCoords(poi);
    if (located) geocoded.push(located);
  }

  if (!geocoded.length) {
    console.log(
      `[rag] POI enrichment: ${preChecked.length} pre-checked, 0 with valid Belarus coords`
    );
    return [];
  }

  const inserted: DiscoveredPoi[] = [];
  for (const poi of geocoded) {
    const ok = await insertPoi(poi);
    if (ok) inserted.push(poi);
  }

  if (inserted.length) {
    console.log(
      `[rag] POI enrichment: ${inserted.length} new POI(s) added: ${inserted.map((p) => p.name).join(", ")}`
    );
  }

  return inserted;
}
