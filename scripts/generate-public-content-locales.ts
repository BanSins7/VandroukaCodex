import fs from "node:fs";
import path from "node:path";
import { articles } from "../client/src/landing/data/articles";
import { allEvents } from "../client/src/landing/data/eventsData";
import { places } from "../client/src/landing/data/places";
import { BLOG_POSTS } from "../client/src/data/blogPosts";
import { TOP_BELARUS_ATTRACTIONS } from "../client/src/constants/attractions";

type Locale = "ru" | "en" | "be" | "zh";
type JsonRecord = Record<string, unknown>;

const ROOT = process.cwd();
const OUTPUT = path.join(ROOT, "client", "src", "i18n", "publicContent.json");
const LANDING_OUTPUT = path.join(
  ROOT,
  "server",
  "landing",
  "src",
  "data",
  "localizedContent.json",
);

function readEnv(file: string) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((line) => line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/))
      .filter((match): match is RegExpMatchArray => Boolean(match))
      .map((match) => [
        match[1],
        match[2].trim().replace(/^(['"])(.*)\1$/, "$2"),
      ]),
  );
}

const env = {
  ...readEnv(path.join(ROOT, "client", ".env.local")),
  ...process.env,
};
const apiKey = env.OPENROUTER_API_KEY;
const model =
  env.OPENROUTER_MODEL_CHAT ||
  env.OPENROUTER_MODEL ||
  "google/gemini-2.5-flash-lite";

if (!apiKey) throw new Error("OPENROUTER_API_KEY is not configured");

const languageNames: Record<Exclude<Locale, "ru">, string> = {
  en: "English",
  be: "Belarusian using the official orthography",
  zh: "Simplified Chinese (zh-CN)",
};

function parseModelJson(content: string): JsonRecord {
  const clean = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(clean) as JsonRecord;
}

async function translateBatch(
  values: JsonRecord,
  locale: Exclude<Locale, "ru">,
  attempt = 1,
): Promise<JsonRecord> {
  const sourceEntries = Object.entries(values);
  const aliases = Object.fromEntries(
    sourceEntries.map(([key], index) => [`k${index}`, key]),
  );
  const aliasedValues = Object.fromEntries(
    sourceEntries.map(([, value], index) => [`k${index}`, value]),
  );
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://beltripplanner.com",
      "X-Title": "Vandrouka offline public-content localization",
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 16000,
      response_format: { type: "json_object" },
      provider: {
        allow_fallbacks: false,
        require_parameters: true,
        data_collection: "deny",
      },
      messages: [
        {
          role: "system",
          content:
            `Translate every human-readable JSON string into ${languageNames[locale]}. ` +
            "Return exactly one JSON object with the same keys, arrays, nesting, numbers, and nulls. " +
            "Use natural, respectful travel-editorial language. Preserve IDs, URLs, image paths, markdown, units, BYN, proper names where appropriate, and punctuation. " +
            "Do not summarize, omit, annotate, or invent facts. Translate place names using established forms or a clear transliteration.",
        },
        { role: "user", content: JSON.stringify(aliasedValues) },
      ],
    }),
  });

  if (!response.ok) {
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      return translateBatch(values, locale, attempt + 1);
    }
    throw new Error(`OpenRouter content translation failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenRouter returned an empty translation");
  let parsed: JsonRecord;
  try {
    parsed = parseModelJson(content);
  } catch (error) {
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      return translateBatch(values, locale, attempt + 1);
    }
    throw error;
  }
  for (const alias of Object.keys(aliases)) {
    if (!(alias in parsed)) {
      if (attempt < 4) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
        return translateBatch(values, locale, attempt + 1);
      }
      throw new Error(`Missing translated content key alias: ${alias}`);
    }
  }
  return Object.fromEntries(
    Object.entries(aliases).map(([alias, sourceKey]) => [sourceKey, parsed[alias]]),
  );
}

function sourceContent() {
  return {
    articles: Object.fromEntries(
      articles.map((article) => [
        article.id,
        { tag: article.tag, title: article.title, content: article.content },
      ]),
    ),
    events: Object.fromEntries(
      allEvents.map((event) => [
        event.id,
        {
          title: event.title,
          category: event.category,
          description: event.description,
          location: event.location ?? "",
          price: event.price ?? "",
        },
      ]),
    ),
    places: Object.fromEntries(
      places.map((place) => [
        place.id,
        {
          title: place.title,
          shortDescription: place.shortDescription,
          content: place.content,
        },
      ]),
    ),
    blog: Object.fromEntries(
      BLOG_POSTS.map((post) => [
        post.id,
        {
          title: post.title,
          excerpt: post.excerpt,
          category: post.category,
          tags: post.tags,
          authorName: post.author.name,
          authorRole: post.author.role,
        },
      ]),
    ),
    blogSharedContent: BLOG_POSTS[0]?.content ?? "",
    attractions: Object.fromEntries(
      TOP_BELARUS_ATTRACTIONS.map((place) => [
        place.id,
        {
          name: place.name,
          description: place.description,
          city: place.city,
          region: place.region,
          country: place.country ?? "Беларусь",
          estimatedTime: place.estimatedTime,
          workingHours: place.workingHours ?? "",
          bestSeason: place.bestSeason ?? "",
        },
      ]),
    ),
  };
}

type PublicContent = ReturnType<typeof sourceContent>;
const ru = sourceContent();
const output: Record<Locale, PublicContent> = fs.existsSync(OUTPUT)
  ? JSON.parse(fs.readFileSync(OUTPUT, "utf8"))
  : ({ ru } as Record<Locale, PublicContent>);
output.ru = ru;

async function translateSection(
  locale: Exclude<Locale, "ru">,
  section: keyof PublicContent,
  batchSize: number,
) {
  const source = ru[section];
  if (typeof source === "string") {
    const translated = await translateBatch({ value: source }, locale);
    output[locale][section] = translated.value as never;
    return;
  }

  const sourceEntries = Object.entries(source as JsonRecord);
  const translatedSection = (output[locale]?.[section] as JsonRecord | undefined) ?? {};
  for (let index = 0; index < sourceEntries.length; index += batchSize) {
    const batchEntries = sourceEntries.slice(index, index + batchSize);
    const missingEntries = batchEntries.filter(([key]) => !(key in translatedSection));
    if (missingEntries.length === 0) continue;
    Object.assign(
      translatedSection,
      await translateBatch(Object.fromEntries(missingEntries), locale),
    );
    output[locale] = {
      ...(output[locale] ?? ({} as PublicContent)),
      [section]: translatedSection,
    };
    fs.writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
    console.log(
      `[content] ${locale}.${section}: ${Math.min(index + batchSize, sourceEntries.length)}/${sourceEntries.length}`,
    );
  }
}

for (const locale of ["en", "be", "zh"] as const) {
  output[locale] ??= {} as PublicContent;
  await translateSection(locale, "articles", 1);
  await translateSection(locale, "events", 4);
  await translateSection(locale, "places", 4);
  await translateSection(locale, "blog", 4);
  await translateSection(locale, "blogSharedContent", 1);
  await translateSection(locale, "attractions", 15);
}

fs.writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
fs.copyFileSync(OUTPUT, LANDING_OUTPUT);
console.log(`[content] wrote ${OUTPUT}`);
console.log(`[content] copied ${LANDING_OUTPUT}`);
