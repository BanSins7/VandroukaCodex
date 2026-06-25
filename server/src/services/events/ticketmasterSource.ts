import { ServerEvent } from "./eventTypes";

const TM_BASE = "https://app.ticketmaster.com/discovery/v2";

interface TicketmasterEvent {
  _embedded?: { events?: TicketmasterApiEvent[] };
}

interface TicketmasterApiEvent {
  id: string;
  name: string;
  description?: string;
  url?: string;
  dates?: { start?: { dateTime?: string; localDate?: string } };
  prices?: Array<{ min?: number; max?: number; currency?: string }>;
  _embedded?: { venues?: TicketmasterVenue[] };
  images?: Array<{ url: string; ratio: string; width: number; height: number }>;
  classifications?: Array<{ primary: boolean; segment?: { name: string }; genre?: { name: string } }>;
}

interface TicketmasterVenue {
  id: string;
  name: string;
  address?: { line1?: string; city?: { name?: string } };
  location?: { longitude: string; latitude: string };
}

// Categories map from Ticketmaster genres to our categories
function mapCategory(genre?: string, segment?: string): string {
  if (!genre) return "Event";
  const g = genre.toLowerCase();
  if (g.includes("music") || g.includes("concert")) return "Concert";
  if (g.includes("festival")) return "Festival";
  if (g.includes("arty")) return "Exhibition";
  if (g.includes("performing") || g.includes("theatre") || g.includes("theater")) return "Theatre";
  if (g.includes("family") || g.includes("kids")) return "Kids";
  if (g.includes("sports")) return "Sport";
  if (g.includes("food") || g.includes("gastro")) return "Gastronomic";
  if (g.includes("education") || g.includes("learning")) return "Educational";
  if (g.includes("travel") || g.includes("tour")) return "Excursion";
  if (g.includes("religious") || g.includes("faith")) return "Religious";
  if (g.includes("nature") || g.includes("eco")) return "Ecological";
  if (g.includes("culture") || g.includes("history")) return "Historical-cultural";
  return "Event";
}

function mapPrice(prices?: TicketmasterApiEvent["prices"]): { price?: string; isFree?: boolean } {
  if (!prices || prices.length === 0) return {};
  const lowest = prices.reduce((min, p) => (p.min ?? Infinity) < min ? p.min! : min, Infinity);
  if (lowest === 0) return { price: "Free", isFree: true };
  return { price: `${lowest} USD` };
}

export async function fetchTicketmasterEvents(_city: string): Promise<ServerEvent[]> {
  const apiKey = process.env.TICKETMASTER_API_KEY;
  if (!apiKey) return [];

  try {
    const params = new URLSearchParams({
      keyword: "Minsk",
      countryCode: "BY",
      size: "50",
      apikey: apiKey,
    });

    const url = `${TM_BASE}/events.json?${params.toString()}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return [];

    const data: TicketmasterEvent = await res.json();
    const events: TicketmasterApiEvent[] = data._embedded?.events ?? [];

    return events
      .filter((ev) => {
        const d = ev.dates?.start?.localDate;
        if (!d) return false;
        return new Date(d) >= new Date(Date.now() - 86400000);
      })
      .map((ev) => {
        const start = ev.dates?.start?.dateTime || ev.dates?.start?.localDate || "";
        const venue = ev._embedded?.venues?.[0];
        const prices = mapPrice(ev.prices);
        const images = ev.images?.filter((i: { ratio: string }) => i.ratio === "16_9" || i.ratio === "3_2") ?? [];
        const imgUrl = images[0]?.url?.replace("{width}", "800").replace("{height}", "450");

        return {
          id: `tm-${ev.id}`,
          source: "ticketmaster",
          sourceUrl: ev.url || `https://www.ticketmaster.com/event/${ev.id}`,
          title: ev.name,
          shortDescription: ev.description?.slice(0, 300),
          category: mapCategory(ev.classifications?.[0]?.genre?.name, ev.classifications?.[0]?.segment?.name),
          imageUrl: imgUrl,
          dateStart: start.slice(0, 10),
          time: start ? start.slice(11, 16) : undefined,
          locationName: venue?.name || undefined,
          address: venue?.address?.line1 || undefined,
          city: venue?.address?.city?.name || "Minsk",
          lat: venue?.location?.latitude ? parseFloat(venue.location.latitude) : undefined,
          lng: venue?.location?.longitude ? parseFloat(venue.location.longitude) : undefined,
          ...prices,
          externalUrl: ev.url || `https://www.ticketmaster.com/event/${ev.id}`,
          lastFetchedAt: new Date().toISOString(),
        };
      });
  } catch {
    return [];
  }
}
