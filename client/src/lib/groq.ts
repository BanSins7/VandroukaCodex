/**
 * Клиентская обёртка над Next.js API routes для AI функций.
 * API ключи хранятся на сервере — клиент их не видит.
 */

export interface RouteAddress {
  city?: string;
  street?: string;
  houseNumber?: string;
  country?: string;
  fullAddress?: string;
}

export interface RoutePoint {
  name: string;
  description: string;
  coordinates: [number, number];
  category: string;
  estimatedTime: string;
  estimatedCost?: number;
  placeId?: string;
  /** Where coordinates came from — surfaced for accuracy badges. */
  source?: "canonical" | "nominatim" | "fallback-ai" | "manual" | "ai";
  /** How trustworthy the placement is. */
  accuracy?: "exact" | "address" | "approximate" | "unknown";
  /** Optional human-readable warning shown next to the point. */
  warning?: string;
  address?: RouteAddress;
  /** OSM metadata, when Nominatim was the source. */
  osmId?: number;
  osmType?: string;
  geocodingQuery?: string;
}

export interface TravelRoute {
  destination: string;
  points: RoutePoint[];
  totalDuration: string;
  description: string;
  selectedRouteAlternative?: {
    id: string;
    label: string;
    color: string;
    mode: "driving" | "transit";
    distance: number;
    duration: number;
    estimatedCost: number;
    geometry: [number, number][];
  };
  budget?: {
    transport: number;
    accommodation: number;
    food: number;
    activities: number;
    total: number;
  };
  memberSelections?: Record<string, string[]>; // userId → activityIds[]
}

export interface AIContext {
  group?: {
    memberCount: number;
    startDate?: string;
    endDate?: string;
    description?: string;
  };
  activities?: string[];
  currentRoute?: string;
  routePoints?: string[];   // names of points in the current route (for AI context)
}

// ── Classify intent ───────────────────────────────────────────────────────────

export async function classifyIntent(
  message: string
): Promise<{ isTravelRelated: boolean; wantsRoute: boolean; reply?: string }> {
  try {
    const res = await fetch("/api/ai/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    if (!res.ok) return { isTravelRelated: true, wantsRoute: false };
    const data = await res.json();
    return {
      isTravelRelated: data.isTravelRelated ?? true,
      wantsRoute: data.wantsRoute ?? false,
      reply: data.reply,
    };
  } catch {
    return { isTravelRelated: true, wantsRoute: false };
  }
}

// ── Generate trip meta ────────────────────────────────────────────────────────

export async function generateTripMeta(
  firstMessage: string
): Promise<{ name: string; description: string }> {
  try {
    const res = await fetch("/api/ai/trip-meta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstMessage }),
    });
    if (!res.ok) return { name: "Новое путешествие", description: "" };
    return res.json();
  } catch {
    return { name: "Новое путешествие", description: "" };
  }
}

// ── Generate route ────────────────────────────────────────────────────────────

export async function generateRoute(
  userMessage: string,
  conversationHistory?: Array<{ role: string; content: string }>,
  context?: AIContext
): Promise<TravelRoute> {
  try {
    const res = await fetch("/api/ai/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userMessage, conversationHistory, context }),
    });
    if (!res.ok) throw new Error("Route API error");
    const data = await res.json();
    return data.route;
  } catch (error) {
    console.error("Error generating route:", error);
    return {
      destination: "Минск",
      description: "Классический маршрут по столице Беларуси",
      totalDuration: "1 день",
      points: [
        {
          name: "Площадь Независимости",
          description: "Одна из крупнейших площадей Европы",
          coordinates: [53.8938, 27.5474],
          category: "культура",
          estimatedTime: "30 минут",
        },
        {
          name: "Верхний город",
          description: "Исторический центр Минска",
          coordinates: [53.9045, 27.5615],
          category: "культура",
          estimatedTime: "1 час",
        },
      ],
    };
  }
}

// ── Chat with AI — streaming ──────────────────────────────────────────────────

/**
 * Стриминговый чат. Принимает callback `onChunk` который вызывается
 * при каждом новом токене. Возвращает полный текст ответа.
 */
export async function chatWithAIStream(
  message: string,
  conversationHistory: Array<{ role: string; content: string }>,
  context: AIContext,
  onChunk: (chunk: string) => void
): Promise<string> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversationHistory, context }),
  });

  if (!res.ok || !res.body) {
    throw new Error("Chat API error");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value, { stream: true });
    const lines = chunk.split("\n");

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") break;

      try {
        const parsed = JSON.parse(data);
        const token = parsed.choices?.[0]?.delta?.content ?? "";
        if (token) {
          fullText += token;
          onChunk(token);
        }
      } catch {
        // skip malformed chunks
      }
    }
  }

  return fullText;
}

// ── Legacy non-streaming (fallback) ──────────────────────────────────────────

export async function chatWithAI(
  message: string,
  conversationHistory: Array<{ role: string; content: string }>
): Promise<string> {
  let result = "";
  await chatWithAIStream(message, conversationHistory, {}, (chunk) => {
    result += chunk;
  });
  return result || "Извините, произошла ошибка. Попробуйте ещё раз.";
}
