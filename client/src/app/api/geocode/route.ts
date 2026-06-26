import { NextRequest, NextResponse } from "next/server";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.3, minLon: 23.1, maxLon: 32.9 };

interface NominatimHit {
  lat: string;
  lon: string;
  display_name: string;
}

function isInBelarus(hit: NominatimHit) {
  const lat = Number(hit.lat);
  const lon = Number(hit.lon);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= BELARUS_BOUNDS.minLat &&
    lat <= BELARUS_BOUNDS.maxLat &&
    lon >= BELARUS_BOUNDS.minLon &&
    lon <= BELARUS_BOUNDS.maxLon
  );
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim();
  if (!query || query.length > 160) {
    return NextResponse.json({ error: "Query must contain 1-160 characters" }, { status: 400 });
  }

  const url = new URL(NOMINATIM_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("countrycodes", "by");
  url.searchParams.set("viewbox", "23.1,56.3,32.9,51.2");
  url.searchParams.set("bounded", "1");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "Accept-Language": "ru,be;q=0.9,en;q=0.7",
        "User-Agent": `Vandrouka/1.0 (${process.env.NEXT_PUBLIC_APP_URL ?? "https://vandrouka.by"})`,
      },
      next: { revalidate: 86_400 },
      signal: controller.signal,
    });

    if (!response.ok) {
      return NextResponse.json({ error: "Geocoding provider unavailable" }, { status: 502 });
    }

    const hits = (await response.json()) as NominatimHit[];
    const hit = hits.find(isInBelarus);
    return NextResponse.json({ hit: hit ?? null });
  } catch {
    return NextResponse.json({ error: "Geocoding provider unavailable" }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
