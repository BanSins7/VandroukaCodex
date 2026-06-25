import { ServerEvent } from "./eventTypes";

interface PredictHQEvent {
  id: string;
  title: string;
  category?: string;
  start?: string;
  end?: string;
  description?: string;
  labels?: string[];
  entities?: Array<{
    formatted_address?: string;
    name?: string;
    type?: string;
  }>;
  location?: [number, number]; // [lon, lat]
}

interface PredictHQResponse {
  count?: number;
  overflow?: boolean;
  next?: string | null;
  previous?: string | null;
  results?: PredictHQEvent[];
}

// Map PredictHQ category to our normalized categories
function mapCategory(cat?: string, labels?: string[]): string {
  const txt = [cat, ...(labels || [])].join(" ").toLowerCase();
  if (txt.includes("concert") || txt.includes("music") || txt.includes("performing")) return "Concert";
  if (txt.includes("festival")) return "Festival";
  if (txt.includes("exhibition") || txt.includes("arts")) return "Exhibition";
  if (txt.includes("theatre") || txt.includes("theater")) return "Theatre";
  if (txt.includes("kids") || txt.includes("family")) return "Kids";
  if (txt.includes("sport") || txt.includes("sports") || txt.includes("race")) return "Sport";
  if (txt.includes("food") || txt.includes("gastro") || txt.includes("dining")) return "Gastronomic";
  if (txt.includes("education") || txt.includes("learning") || txt.includes("conference")) return "Educational";
  if (txt.includes("travel") || txt.includes("tour")) return "Excursion";
  if (txt.includes("religious") || txt.includes("faith") || txt.includes("church")) return "Religious";
  if (txt.includes("nature") || txt.includes("eco")) return "Ecological";
  if (txt.includes("history") || txt.includes("cultural")) return "Historical-cultural";
  if (txt.includes("active") || txt.includes("outdoor") || txt.includes("adventure")) return "Active";
  return "Event";
}

export async function fetchPredictHqEvents(city: string): Promise<ServerEvent[]> {
  const apiKey = process.env.PREDICTHQ_API_KEY;
  if (!apiKey) return [];

  try {
    const today = new Date().toISOString().slice(0, 10);
    const params = new URLSearchParams({
      q: city || "Minsk",
      "start.gte": today,
      country: "BY",
      limit: "30",
    });

    const url = `https://api.predicthq.com/v1/events?${params.toString()}`;

    const res = await fetch(url, {
      headers: { "Authorization": `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return [];

    const data: PredictHQResponse = await res.json();
    const events = data.results ?? [];

    return events.map((ev) => {
      const start = ev.start || "";
      const location = ev.entities?.find((e) => e.type === "venue" || e.type === "place");
      const lat = ev.location?.[1];
      const lng = ev.location?.[0];

      return {
        id: `phq-${ev.id}`,
        source: "predicthq",
        sourceUrl: undefined,
        title: ev.title,
        shortDescription: ev.description?.slice(0, 300),
        category: mapCategory(ev.category, ev.labels),
        imageUrl: undefined,
        dateStart: start.slice(0, 10),
        time: start.length > 10 ? start.slice(11, 16) : undefined,
        locationName: location?.name || undefined,
        address: location?.formatted_address || undefined,
        city: city || "Minsk",
        lat: lat ?? undefined,
        lng: lng ?? undefined,
        externalUrl: `https://predicthq.com/events/${ev.id}`,
        lastFetchedAt: new Date().toISOString(),
      };
    });
  } catch {
    return [];
  }
}
