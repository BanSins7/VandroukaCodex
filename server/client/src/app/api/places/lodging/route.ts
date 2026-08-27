import { NextRequest, NextResponse } from "next/server";
import { getBackendApiUrl } from "@/lib/backendUrl";

const BELARUS_BOUNDS = {
  minLat: 51.1,
  maxLat: 56.3,
  minLng: 23.1,
  maxLng: 32.8,
};

type CatalogLodging = {
  id: string;
  name: string;
  coordinates: [number, number];
  sourceCategory?: string | null;
};

function isBelarusCoordinate(lat: number, lng: number) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BELARUS_BOUNDS.minLat &&
    lat <= BELARUS_BOUNDS.maxLat &&
    lng >= BELARUS_BOUNDS.minLng &&
    lng <= BELARUS_BOUNDS.maxLng
  );
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a[0] * Math.PI) / 180) *
      Math.cos((b[0] * Math.PI) / 180) *
      sinLon * sinLon;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      coordinates?: unknown;
      radiusMeters?: unknown;
      limit?: unknown;
      excludeNames?: unknown;
    };
    const coordinates = Array.isArray(body.coordinates)
      ? body.coordinates.map(Number)
      : [];
    const lat = coordinates[0];
    const lng = coordinates[1];
    if (!isBelarusCoordinate(lat, lng)) {
      return NextResponse.json({ lodging: null }, { status: 400 });
    }

    const radiusKm = Math.max(
      1,
      Math.min(50, (Number(body.radiusMeters) || 20000) / 1000),
    );
    const limit = Math.max(1, Math.min(48, Number(body.limit) || 24));
    const excludeNames = new Set(
      (Array.isArray(body.excludeNames) ? body.excludeNames : [])
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    );

    const params = new URLSearchParams({
      kind: "lodging",
      limit: "48",
      page: "1",
      nearLat: String(lat),
      nearLng: String(lng),
      sort: "distance",
    });
    const response = await fetch(
      `${getBackendApiUrl()}/locations/catalog?${params.toString()}`,
      { cache: "no-store" },
    );
    if (!response.ok) {
      throw new Error(`catalog lodging -> ${response.status}`);
    }

    const data = (await response.json()) as { items?: CatalogLodging[] };
    const anchor: [number, number] = [lat, lng];
    const lodging = (data.items ?? [])
      .filter((item) =>
        Array.isArray(item.coordinates) &&
        item.coordinates.length === 2 &&
        !excludeNames.has(String(item.name ?? "").trim().toLowerCase()),
      )
      .map((item) => ({ item, distanceKm: haversineKm(anchor, item.coordinates) }))
      .filter(({ distanceKm }) => distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limit)[0]?.item;

    if (!lodging) return NextResponse.json({ lodging: null });

    return NextResponse.json({
      lodging: {
        id: lodging.id,
        name: lodging.name,
        coordinates: lodging.coordinates,
        kind: lodging.sourceCategory ?? "lodging",
        osmId: 0,
      },
    });
  } catch (error) {
    console.warn("[catalog-lodging] lookup failed:", error);
    return NextResponse.json({ lodging: null }, { status: 200 });
  }
}
