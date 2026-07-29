import { NextRequest, NextResponse } from "next/server";
import { fetchNearestLodging } from "@/lib/osmOverpass";

const BELARUS_BOUNDS = {
  minLat: 51,
  maxLat: 56.3,
  minLng: 23,
  maxLng: 32.9,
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

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      coordinates?: unknown;
      radiusMeters?: unknown;
      limit?: unknown;
      locale?: unknown;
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

    const radiusMeters = Math.max(
      1000,
      Math.min(25000, Number(body.radiusMeters) || 15000),
    );
    const limit = Math.max(1, Math.min(25, Number(body.limit) || 12));
    const locale =
      typeof body.locale === "string" && ["ru", "be", "en", "zh"].includes(body.locale)
        ? body.locale
        : "ru";
    const excludeNames = Array.isArray(body.excludeNames)
      ? body.excludeNames
          .filter((value): value is string => typeof value === "string")
          .map((value) => value.trim())
          .filter(Boolean)
          .slice(0, 30)
      : [];

    const lodging = await fetchNearestLodging([lat, lng], {
      radiusMeters,
      limit,
      locale,
      excludeNames,
    });
    return NextResponse.json({ lodging });
  } catch (error) {
    console.warn("[overpass] lodging lookup failed:", error);
    return NextResponse.json({ lodging: null }, { status: 200 });
  }
}
