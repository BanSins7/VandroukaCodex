import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import ru from "@/i18n/locales/ru/translation.json";
import en from "@/i18n/locales/en/translation.json";
import be from "@/i18n/locales/be/translation.json";
import zh from "@/i18n/locales/zh/translation.json";
import { isSupportedLocale, SUPPORTED_LOCALES, type AppLocale } from "@/i18n/locales";

const localeResources = { ru, en, be, zh } as const;
const localeNames = { ru: "Russian", en: "English", be: "Belarusian", zh: "Simplified Chinese" } as const;

function isValidLocale(v: string): v is AppLocale {
  return isSupportedLocale(v);
}

function requestLocale(req: NextRequest): keyof typeof localeResources {
  // Приоритет 1: i18n cookie (устанавливается через persistLocale)
  const cookieValue = req.cookies.get("vandrouka.language")?.value;
  if (isValidLocale(cookieValue)) return cookieValue;

  // Приоритет 2: URL path (App Router i18n routing — /ru/..., /en/..., /be/..., /zh/...)
  const url = new URL(req.url);
  const pathSegment = url.pathname.split("/").filter(Boolean)[0];
  if (isValidLocale(pathSegment)) return pathSegment;

  // Приоритет 3: Accept-Language header
  const acceptLang = req.headers.get("accept-language") ?? "";
  const headerLocale = SUPPORTED_LOCALES.find((l) => acceptLang.includes(l)) ?? null;
  if (isValidLocale(headerLocale)) return headerLocale;

  // Fallback
  return "ru";
}

export async function POST(req: NextRequest) {
  const locale = requestLocale(req);
  const fallbackName = localeResources[locale].aiFallback.newTrip;
  if (!isAiConfigured()) {
    return NextResponse.json({ name: fallbackName, description: "" });
  }

  try {
    const { firstMessage } = await req.json();

    const response = await createChatCompletion({
      task: "classify",
      messages: [
        {
          role: "system",
          content: `Create a short trip name (3-5 words) and a one-sentence description for travel in Belarus. Write both values in ${localeNames[locale]}. Return JSON only: {"name":"...","description":"..."}.`,
        },
        { role: "user", content: firstMessage },
      ],
      temperature: 0.7,
      max_tokens: 100,
    });

    if (!response.ok) {
      return NextResponse.json({ name: fallbackName, description: "" });
    }

    const data = await response.json();
    const content = data.choices[0]?.message?.content || "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json({ name: fallbackName, description: "" });
    }

    const result = JSON.parse(jsonMatch[0]);
    return NextResponse.json({
      name: result.name || fallbackName,
      description: result.description || "",
    });
  } catch {
    return NextResponse.json({ name: fallbackName, description: "" });
  }
}
