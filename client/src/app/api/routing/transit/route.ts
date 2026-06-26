import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.3, minLon: 23.1, maxLon: 32.9 };
const OTP_TIMEOUT_MS = 20_000;

type Coordinates = { lat: number; lon: number };
type FailureReason =
  | "otp-missing"
  | "otp-unavailable"
  | "transit-unavailable"
  | "walking-better-than-transit";

interface OtpLeg {
  distance?: number;
  duration?: number;
  mode?: string;
  fromPlace?: { name?: string | null; quay?: { name?: string | null } | null } | null;
  toPlace?: { name?: string | null; quay?: { name?: string | null } | null } | null;
  line?: {
    publicCode?: string | null;
    name?: string | null;
    transportMode?: string | null;
  } | null;
  pointsOnLink?: { points?: string | null } | null;
}

interface OtpTripPattern {
  duration?: number;
  distance?: number;
  legs?: OtpLeg[];
}

const PLAN_QUERY = `
  query PlanTransit($from: Location!, $to: Location!, $dateTime: DateTime!) {
    trip(
      from: $from
      to: $to
      dateTime: $dateTime
      numTripPatterns: 3
      walkReluctance: 5.0
      walkSpeed: 1.3
      maxDirectDurationForMode: [{ streetMode: foot, duration: "PT15M" }]
      modes: {
        accessMode: foot
        egressMode: foot
        transportModes: [
          { transportMode: bus }
          { transportMode: tram }
          { transportMode: trolleybus }
          { transportMode: metro }
          { transportMode: rail }
        ]
      }
    ) {
      routingErrors {
        code
        description
      }
      tripPatterns {
        duration
        distance
        legs {
          distance
          duration
          mode
          fromPlace {
            name
            quay { name }
          }
          toPlace {
            name
            quay { name }
          }
          line {
            publicCode
            name
            transportMode
          }
          pointsOnLink { points }
        }
      }
    }
  }
`;

function getOtpUrl(): string | null {
  const configured = process.env.OTP_URL ?? process.env.NEXT_PUBLIC_OTP_URL;
  if (configured) return configured.replace(/\/$/, "");
  return process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : null;
}

function isCoordinate(value: unknown): value is Coordinates {
  if (!value || typeof value !== "object") return false;
  const point = value as Coordinates;
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    point.lat >= BELARUS_BOUNDS.minLat &&
    point.lat <= BELARUS_BOUNDS.maxLat &&
    point.lon >= BELARUS_BOUNDS.minLon &&
    point.lon <= BELARUS_BOUNDS.maxLon
  );
}

function decodePolyline(encoded: string): [number, number][] {
  let index = 0;
  let lat = 0;
  let lon = 0;
  const coordinates: [number, number][] = [];

  while (index < encoded.length) {
    const decodeValue = () => {
      let shift = 0;
      let result = 0;
      let byte = 0;

      do {
        if (index >= encoded.length) throw new Error("Malformed OTP polyline");
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);

      return result & 1 ? ~(result >> 1) : result >> 1;
    };

    lat += decodeValue();
    lon += decodeValue();
    coordinates.push([lat / 1e5, lon / 1e5]);
  }

  return coordinates;
}

function placeName(place?: OtpLeg["fromPlace"]): string | undefined {
  return place?.quay?.name ?? place?.name ?? undefined;
}

function routeWithinBelarus(geometry: [number, number][]): boolean {
  return geometry.every(([lat, lon]) => isCoordinate({ lat, lon }));
}

function parseRoutes(patterns: OtpTripPattern[]) {
  return patterns.slice(0, 3).flatMap((pattern) => {
    if (!pattern.legs?.length) return [];

    const geometry = pattern.legs.flatMap((leg, index) => {
      const points = leg.pointsOnLink?.points;
      if (!points) return [];
      const decoded = decodePolyline(points);
      return index === 0 ? decoded : decoded.slice(1);
    });

    if (geometry.length < 2 || !routeWithinBelarus(geometry)) return [];

    return [{
      distance:
        pattern.distance ??
        pattern.legs.reduce((sum, leg) => sum + (leg.distance ?? 0), 0),
      duration:
        pattern.duration ??
        pattern.legs.reduce((sum, leg) => sum + (leg.duration ?? 0), 0),
      geometry,
      instructions: pattern.legs.map((leg) => {
        const mode = leg.line?.transportMode ?? leg.mode;
        const isWalk = mode?.toLowerCase() === "foot";
        return {
          type: isWalk ? "walk" : "transit",
          mode,
          line: leg.line?.publicCode ?? leg.line?.name ?? undefined,
          from: placeName(leg.fromPlace),
          to: placeName(leg.toPlace),
          distance: leg.distance ?? 0,
          duration: leg.duration ?? 0,
          geometry: leg.pointsOnLink?.points
            ? decodePolyline(leg.pointsOnLink.points)
            : [],
        };
      }),
    }];
  });
}

async function callOtp(body: unknown, timeoutMs = OTP_TIMEOUT_MS) {
  const otpUrl = getOtpUrl();
  if (!otpUrl) return { response: null, failureReason: "otp-missing" as FailureReason };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${otpUrl}/otp/transmodel/v3`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    return response.ok
      ? { response, failureReason: null }
      : { response: null, failureReason: "otp-unavailable" as FailureReason };
  } catch {
    return { response: null, failureReason: "otp-unavailable" as FailureReason };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET() {
  const otpUrl = getOtpUrl();
  if (!otpUrl) {
    return NextResponse.json(
      { ok: false, configured: false, failureReason: "otp-missing" },
      { status: 503 }
    );
  }

  const result = await callOtp({ query: "query Health { __typename }" }, 3_000);
  return NextResponse.json(
    {
      ok: Boolean(result.response),
      configured: true,
      failureReason: result.failureReason,
    },
    { status: result.response ? 200 : 503 }
  );
}

export async function POST(request: NextRequest) {
  let payload: { start?: unknown; end?: unknown; dateTime?: unknown };

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isCoordinate(payload.start) || !isCoordinate(payload.end)) {
    return NextResponse.json(
      { error: "Start and end must be valid coordinates inside Belarus" },
      { status: 400 }
    );
  }

  const dateTime =
    typeof payload.dateTime === "string" && !Number.isNaN(Date.parse(payload.dateTime))
      ? new Date(payload.dateTime).toISOString()
      : new Date().toISOString();

  const result = await callOtp({
    query: PLAN_QUERY,
    variables: {
      from: {
        coordinates: {
          latitude: payload.start.lat,
          longitude: payload.start.lon,
        },
      },
      to: {
        coordinates: {
          latitude: payload.end.lat,
          longitude: payload.end.lon,
        },
      },
      dateTime,
    },
  });

  if (!result.response) {
    return NextResponse.json({ routes: [], failureReason: result.failureReason });
  }

  try {
    const data = await result.response.json();
    if (data?.errors?.length) {
      console.warn("[transit] OTP GraphQL errors:", data.errors);
      return NextResponse.json({ routes: [], failureReason: "transit-unavailable" });
    }

    const trip = data?.data?.trip;
    const routes = parseRoutes(trip?.tripPatterns ?? []);
    if (routes.length > 0) return NextResponse.json({ routes });

    const walkingBetter = (trip?.routingErrors ?? []).some(
      (error: { code?: string }) => error.code === "walkingBetterThanTransit"
    );
    return NextResponse.json({
      routes: [],
      failureReason: walkingBetter
        ? "walking-better-than-transit"
        : "transit-unavailable",
    });
  } catch (error) {
    console.error("[transit] Invalid OTP response:", error);
    return NextResponse.json({ routes: [], failureReason: "transit-unavailable" });
  }
}
