import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";

type Candidate = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  sourceCategory?: string | null;
  city?: string | null;
  region?: string | null;
  rating?: number | null;
  duration?: string | null;
  entryFee?: number | null;
  coordinates?: [number, number];
};

function backendOrigin(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}

async function assertPaidAccess(req: NextRequest): Promise<Response | null> {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  try {
    const response = await fetch(`${backendOrigin()}/api/billing/me`, {
      headers: { Authorization: authorization },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const payload = await response.json().catch(() => ({})) as { tier?: string; error?: string; code?: string };
    if (!response.ok) {
      return Response.json(
        { error: payload.error ?? "Unable to verify billing access", code: payload.code ?? "BILLING_ACCESS_FAILED" },
        { status: response.status },
      );
    }
    if (!payload.tier || payload.tier === "FREE") {
      return Response.json(
        { error: "Alesya route personalization is available on a paid plan", code: "ALESYA_SUBSCRIPTION_REQUIRED" },
        { status: 402 },
      );
    }
    return null;
  } catch (error) {
    console.error("[onboarding-route] billing check failed", error);
    return Response.json({ error: "Unable to verify paid access", code: "BILLING_ACCESS_UNAVAILABLE" }, { status: 503 });
  }
}

function parseIds(value: unknown, allowed: Set<string>, max: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const id = typeof item === "string" ? item.trim() : "";
    if (!id || !allowed.has(id) || seen.has(id) || seen.size >= max) return [];
    seen.add(id);
    return [id];
  });
}

function parseSelection(content: string, allowed: Set<string>) {
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }
  }
  if (!parsed) return { routeIds: [] as string[], recommendedIds: [] as string[] };
  const routeIds = parseIds(parsed.routeIds, allowed, 7);
  const routeSet = new Set(routeIds);
  const recommendedIds = parseIds(parsed.recommendedIds, allowed, 8).filter((id) => !routeSet.has(id));
  return { routeIds, recommendedIds };
}

function candidateBlock(candidates: Candidate[]): string {
  return candidates.map((place) => [
    `id=${place.id}`,
    `name=${place.name}`,
    `description=${String(place.description ?? "").replace(/\s+/g, " ").slice(0, 360)}`,
    `category=${place.sourceCategory || place.category || ""}`,
    `city=${place.city ?? ""}`,
    `region=${place.region ?? ""}`,
    `rating=${place.rating ?? ""}`,
    `duration=${place.duration ?? ""}`,
    `entryFee=${place.entryFee ?? ""}`,
  ].join("; ")).join("\n");
}

export async function POST(req: NextRequest) {
  const denied = await assertPaidAccess(req);
  if (denied) return denied;
  if (!isAiConfigured()) {
    return Response.json({ error: "Alesya is unavailable", code: "AI_NOT_CONFIGURED" }, { status: 503 });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
  const candidates = rawCandidates.flatMap((raw): Candidate[] => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!id || !name) return [];
    return [{
      id,
      name,
      description: typeof row.description === "string" ? row.description : "",
      category: typeof row.category === "string" ? row.category : "",
      sourceCategory: typeof row.sourceCategory === "string" ? row.sourceCategory : null,
      city: typeof row.city === "string" ? row.city : null,
      region: typeof row.region === "string" ? row.region : null,
      rating: typeof row.rating === "number" ? row.rating : null,
      duration: typeof row.duration === "string" ? row.duration : null,
      entryFee: typeof row.entryFee === "number" ? row.entryFee : null,
      coordinates: Array.isArray(row.coordinates) && row.coordinates.length === 2
        ? [Number(row.coordinates[0]), Number(row.coordinates[1])] as [number, number]
        : undefined,
    }];
  }).slice(0, 60);

  if (candidates.length === 0) {
    return Response.json({ routeIds: [], recommendedIds: [] });
  }

  const goals = Array.isArray(body.selectedTripGoals)
    ? body.selectedTripGoals.map((item) => String(item)).filter(Boolean).slice(0, 8)
    : [];
  const customWish = String(body.customTripGoal ?? "").trim().slice(0, 600);
  const departure = body.departure && typeof body.departure === "object" ? body.departure : {};
  const dates = body.dates && typeof body.dates === "object" ? body.dates : {};
  const budget = body.budget && typeof body.budget === "object" ? body.budget : {};
  const locale = String(body.locale ?? "ru").slice(0, 12);

  const allowed = new Set(candidates.map((place) => place.id));
  const prompt = `Ты — Алеся, AI-гид BELTRIP. Подбери человеку маршрут на этапе онбординга.

ЖЁСТКИЕ ПРАВИЛА:
1. Используй ТОЛЬКО id из списка CANDIDATES. Не придумывай места и id.
2. Главный приоритет — свободный текст пользователя «Свои пожелания». Затем выбранные категории.
3. Если пожелание уточняет стиль (тихо, вода, архитектура, дети, гастрономия и т.д.), сопоставляй его с названием и описанием кандидатов.
4. Учитывай место отправления, даты и бюджет. Избегай бессмысленных географических скачков.
5. routeIds: 3–5 основных мест (если релевантных меньше — меньше). recommendedIds: до 4 дополнительных мест.
6. Не дублируй id между массивами.
7. Верни ТОЛЬКО JSON: {"routeIds":["id"],"recommendedIds":["id"]}.

Язык пользователя: ${locale}
Категории: ${goals.join(", ") || "не указаны"}
Свои пожелания: ${customWish || "не указаны"}
Место отправления: ${JSON.stringify(departure)}
Даты: ${JSON.stringify(dates)}
Бюджет: ${JSON.stringify(budget)}

CANDIDATES:
${candidateBlock(candidates)}`;

  try {
    const response = await createChatCompletion({
      task: "route",
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: customWish || `Подбери маршрут по категориям: ${goals.join(", ")}` },
      ],
      temperature: 0.1,
      max_tokens: 600,
    });
    if (!response.ok) {
      return Response.json({ error: "Alesya route selection failed", code: "AI_PROVIDER_FAILED" }, { status: 502 });
    }
    const data = await response.json();
    const selection = parseSelection(String(data.choices?.[0]?.message?.content ?? ""), allowed);
    if (selection.routeIds.length === 0) {
      return Response.json({ error: "Alesya returned no verified locations", code: "AI_EMPTY_SELECTION" }, { status: 422 });
    }
    return Response.json(selection);
  } catch (error) {
    console.error("[onboarding-route] AI selection failed", error);
    return Response.json({ error: "Alesya route selection failed", code: "AI_ROUTE_FAILED" }, { status: 502 });
  }
}
