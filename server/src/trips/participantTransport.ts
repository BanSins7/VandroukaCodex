import { query, queryOne, withTransaction, type DbClient } from "../db.js";
import { isCoordInBelarus } from "../lib/geo.js";
import { geocodeSearch, type GeocodeHit } from "../lib/geocoder.js";
import { uuid } from "../lib/ids.js";
import type { TripRole } from "./access.js";
import { safeJSON } from "./mapper.js";
import { estimateParticipantLeg } from "./transportEstimator.js";

export const PARTICIPANT_COLOR_KEYS = [
  "indigo",
  "amber",
  "teal",
  "magenta",
  "sky",
  "lime",
  "violet",
  "coral",
] as const;

export type ParticipantColorKey = (typeof PARTICIPANT_COLOR_KEYS)[number];
export type ParticipantTransportMode = "car" | "bus" | "train" | "flight" | "transit" | "walking";
export type ParticipantPlanStatus = "draft" | "confirmed" | "stale" | "unavailable";

export type VerifiedTravelPlace = {
  label: string;
  city: string;
  country: string;
  countryCode: string | null;
  coordinates: [number, number];
  source: "nominatim" | "route-stop";
  sourceId: string;
  verifiedAt: string;
};

export type ParticipantTravelLeg = {
  id: string;
  direction: "outbound" | "return";
  sequence: number;
  from: VerifiedTravelPlace;
  to: VerifiedTravelPlace;
  mode: ParticipantTransportMode;
  status: "ready" | "unavailable";
  geometry: [number, number][] | null;
  geometrySource: "osrm" | "semantic-flight" | "estimated-line" | null;
  providerSource: string | null;
  fetchedAt: string;
  expiresAt: string | null;
  durationMinutes: number | null;
  distanceKm: number | null;
  offers: Array<{
    title: string;
    number: string | null;
    departure: string | null;
    arrival: string | null;
  }>;
  actions: Array<{ kind: "route" | "fuel"; url: string }>;
};

export type ParticipantTravelPlan = {
  id: string;
  tripId: string;
  membershipId: string;
  userId: string;
  userName: string;
  userAvatar: string | null;
  origin: VerifiedTravelPlace;
  destination: VerifiedTravelPlace;
  returnPlace: VerifiedTravelPlace;
  transit: VerifiedTravelPlace[];
  outboundAt: string;
  returnAt: string;
  mode: ParticipantTransportMode;
  providerOffer: Record<string, unknown> | null;
  providerSource: string | null;
  providerFetchedAt: string | null;
  providerExpiresAt: string | null;
  estimatedDurationMinutes: number | null;
  estimatedDistanceKm: number | null;
  estimatedCost: number | null;
  currency: "BYN" | "EUR" | "USD" | "RUB";
  colorKey: ParticipantColorKey;
  status: ParticipantPlanStatus;
  revision: number;
  legs: ParticipantTravelLeg[];
  updatedAt: string;
};

export type ParticipantTransportSnapshot = {
  participants: Array<{
    membershipId: string;
    userId: string;
    name: string;
    avatar: string | null;
    role: "organizer" | "member";
  }>;
  plans: ParticipantTravelPlan[];
  costs: Array<{
    membershipId: string;
    userId: string;
    amount: number | null;
    currency: "BYN" | "EUR" | "USD" | "RUB";
    estimateLabel: "manual-estimate" | "local-estimate";
    source: string | null;
    fetchedAt: string | null;
    expiresAt: string | null;
    status: ParticipantPlanStatus;
  }>;
};

export type SaveParticipantTravelPlanInput = {
  revision: number;
  originQuery: string;
  returnQuery?: string;
  transitQueries: string[];
  destinationQuery?: string;
  destinationStopId?: string;
  outboundAt: string;
  returnAt: string;
  mode: ParticipantTransportMode;
  currency?: string;
  estimatedCost?: number | null;
  confirm: boolean;
};

type MemberTarget = {
  membership_id: string;
  user_id: string;
  name: string;
  avatar: string | null;
};

type PlanRow = {
  id: string;
  trip_id: string;
  membership_id: string;
  user_id: string;
  user_name: string;
  user_avatar: string | null;
  origin_json: unknown;
  destination_json: unknown;
  return_json: unknown;
  transit_json: unknown;
  outbound_at: string;
  return_at: string;
  mode: ParticipantTransportMode;
  provider_offer_json: unknown;
  provider_source: string | null;
  provider_fetched_at: string | null;
  provider_expires_at: string | null;
  estimated_duration_minutes: number | null;
  estimated_distance_km: string | null;
  estimated_cost: string | null;
  currency: "BYN" | "EUR" | "USD" | "RUB";
  color_key: ParticipantColorKey;
  status: ParticipantPlanStatus;
  revision: number;
  legs_json: unknown;
  updated_at: string;
};

export class ParticipantTransportError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409 | 422 | 503,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export function canMutateParticipantPlan(
  role: Exclude<TripRole, "outsider">,
  actorUserId: string,
  targetUserId: string
): boolean {
  if (role === "organizer") return true;
  return role === "member" && actorUserId === targetUserId;
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function chooseParticipantColorKey(
  membershipId: string,
  used: ReadonlySet<string>
): ParticipantColorKey {
  const start = stableHash(membershipId) % PARTICIPANT_COLOR_KEYS.length;
  for (let offset = 0; offset < PARTICIPANT_COLOR_KEYS.length; offset += 1) {
    const key = PARTICIPANT_COLOR_KEYS[(start + offset) % PARTICIPANT_COLOR_KEYS.length]!;
    if (!used.has(key)) return key;
  }
  return PARTICIPANT_COLOR_KEYS[start]!;
}

export function participantLineStyle(colorKey: ParticipantColorKey) {
  const index = Math.max(0, PARTICIPANT_COLOR_KEYS.indexOf(colorKey));
  return {
    colorKey,
    dashArray: [undefined, "12 7", "3 7", "16 5 3 5", "7 5", "2 5", "14 4 2 4", "9 3 2 3"][index],
    weight: 4 + (index % 3),
    label: String(index + 1),
  };
}

export function normalizeTransportCurrency(value: string | undefined): "BYN" | "EUR" | "USD" | "RUB" {
  const normalized = value?.trim().toUpperCase();
  return normalized === "EUR" || normalized === "USD" || normalized === "RUB" ? normalized : "BYN";
}

export function participantPlanStatusAt(
  row: { status: ParticipantPlanStatus; providerExpiresAt: string | null },
  now = Date.now()
): ParticipantPlanStatus {
  if (
    row.status === "confirmed" &&
    row.providerExpiresAt &&
    Date.parse(row.providerExpiresAt) <= now
  ) {
    return "stale";
  }
  return row.status;
}

function mapPlanRow(row: PlanRow): ParticipantTravelPlan {
  return {
    id: row.id,
    tripId: row.trip_id,
    membershipId: row.membership_id,
    userId: row.user_id,
    userName: row.user_name,
    userAvatar: row.user_avatar,
    origin: safeJSON(row.origin_json, null as unknown as VerifiedTravelPlace),
    destination: safeJSON(row.destination_json, null as unknown as VerifiedTravelPlace),
    returnPlace: safeJSON(row.return_json, null as unknown as VerifiedTravelPlace),
    transit: safeJSON(row.transit_json, [] as VerifiedTravelPlace[]),
    outboundAt: row.outbound_at,
    returnAt: row.return_at,
    mode: row.mode,
    providerOffer: safeJSON(row.provider_offer_json, null as Record<string, unknown> | null),
    providerSource: row.provider_source,
    providerFetchedAt: row.provider_fetched_at,
    providerExpiresAt: row.provider_expires_at,
    estimatedDurationMinutes: row.estimated_duration_minutes,
    estimatedDistanceKm: row.estimated_distance_km == null ? null : Number(row.estimated_distance_km),
    estimatedCost: row.estimated_cost == null ? null : Number(row.estimated_cost),
    currency: row.currency,
    colorKey: row.color_key,
    status: participantPlanStatusAt({ status: row.status, providerExpiresAt: row.provider_expires_at }),
    revision: row.revision,
    legs: safeJSON(row.legs_json, [] as ParticipantTravelLeg[]),
    updatedAt: row.updated_at,
  };
}

function countryCodeFromHit(hit: GeocodeHit): string | null {
  return hit.address?.country_code?.trim().toUpperCase() || null;
}

function cityFromHit(hit: GeocodeHit): string {
  const address = hit.address ?? {};
  return (
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.state ||
    hit.displayName.split(",")[0] ||
    ""
  ).trim();
}

export async function resolveParticipantTravelPlace(rawQuery: string): Promise<VerifiedTravelPlace> {
  const label = rawQuery.trim();
  if (label.length < 2 || label.length > 180) {
    throw new ParticipantTransportError(400, "INVALID_TRAVEL_PLACE", "Enter a valid departure, return, or transit place");
  }
  const result = await geocodeSearch(label, { allowOutsideBelarus: true });
  if (!result.ok || !result.hit) {
    throw new ParticipantTransportError(
      result.reason === "upstream-error" ? 503 : 422,
      "TRAVEL_PLACE_NOT_VERIFIED",
      "The travel place could not be verified. Check the city and country."
    );
  }
  const hit = result.hit;
  return {
    label,
    city: cityFromHit(hit),
    country: hit.address?.country?.trim() || "",
    countryCode: countryCodeFromHit(hit),
    coordinates: [hit.lat, hit.lon],
    source: "nominatim",
    sourceId: `nominatim:${hit.osmType ?? "place"}:${hit.osmId ?? `${hit.lat},${hit.lon}`}`,
    verifiedAt: new Date().toISOString(),
  };
}

async function resolveRouteDestination(tripId: string, stopId: string): Promise<VerifiedTravelPlace> {
  const stop = await queryOne<{
    id: string;
    name: string;
    city: string | null;
    lat: string;
    lng: string;
    stop_type: string;
  }>(
    `SELECT id, name, city, lat, lng, stop_type
     FROM route_stops
     WHERE trip_id = $1 AND id = $2`,
    [tripId, stopId]
  );
  const lat = Number(stop?.lat);
  const lng = Number(stop?.lng);
  if (
    !stop ||
    stop.stop_type !== "attraction" ||
    !isCoordInBelarus(lat, lng)
  ) {
    throw new ParticipantTransportError(
      422,
      "DESTINATION_NOT_BELARUS_POI",
      "Choose a verified Belarus tourist stop from the trip route"
    );
  }
  return {
    label: stop.name,
    city: stop.city?.trim() || stop.name,
    country: "Беларусь",
    countryCode: "BY",
    coordinates: [lat, lng],
    source: "route-stop",
    sourceId: stop.id,
    verifiedAt: new Date().toISOString(),
  };
}

export function isDomesticBelarusFlight(origin: VerifiedTravelPlace, destination: VerifiedTravelPlace): boolean {
  return (
    isCoordInBelarus(origin.coordinates[0], origin.coordinates[1]) &&
    isCoordInBelarus(destination.coordinates[0], destination.coordinates[1])
  );
}

function yandexRouteUrl(points: VerifiedTravelPlace[], walking: boolean): string | null {
  if (points.length < 2 || points.some((point) => !Number.isFinite(point.coordinates[0]) || !Number.isFinite(point.coordinates[1]))) {
    return null;
  }
  const url = new URL("https://yandex.ru/maps/");
  url.searchParams.set("rtext", points.map((point) => point.coordinates.join(",")).join("~"));
  url.searchParams.set("rtt", walking ? "pd" : "auto");
  return url.toString();
}

function yandexFuelUrl(points: VerifiedTravelPlace[]): string | null {
  const routeUrl = yandexRouteUrl(points, false);
  if (!routeUrl) return null;
  const url = new URL(routeUrl);
  url.searchParams.set("text", "АЗС");
  return url.toString();
}

async function calculateOsrmLeg(
  from: VerifiedTravelPlace,
  to: VerifiedTravelPlace,
  mode: "car" | "walking"
): Promise<Pick<ParticipantTravelLeg, "status" | "geometry" | "geometrySource" | "providerSource" | "durationMinutes" | "distanceKm" | "offers" | "actions">> {
  const profile = mode === "walking" ? "foot" : "driving";
  const base = (process.env.OSRM_BASE_URL ?? process.env.OSRM_BASE ?? "https://router.project-osrm.org").replace(/\/$/, "");
  const [fromLat, fromLng] = from.coordinates;
  const [toLat, toLng] = to.coordinates;
  const url = `${base}/route/v1/${profile}/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=false`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error(`OSRM ${response.status}`);
    const data = (await response.json()) as {
      routes?: Array<{ distance?: number; duration?: number; geometry?: { coordinates?: [number, number][] } }>;
    };
    const route = data.routes?.[0];
    const geometry = route?.geometry?.coordinates
      ?.map(([lng, lat]) => [lat, lng] as [number, number])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
    if (!route || !geometry || geometry.length < 2 || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
      throw new Error("OSRM returned no verified route");
    }
    const actionUrl = yandexRouteUrl([from, to], mode === "walking");
    const fuelUrl = mode === "car" ? yandexFuelUrl([from, to]) : null;
    return {
      status: "ready",
      geometry,
      geometrySource: "osrm",
      providerSource: "osrm",
      durationMinutes: Math.round((route.duration ?? 0) / 60),
      distanceKm: Math.round(((route.distance ?? 0) / 1000) * 1000) / 1000,
      offers: [],
      actions: [
        ...(actionUrl ? [{ kind: "route" as const, url: actionUrl }] : []),
        ...(fuelUrl ? [{ kind: "fuel" as const, url: fuelUrl }] : []),
      ],
    };
  } catch {
    return {
      status: "unavailable",
      geometry: null,
      geometrySource: null,
      providerSource: "osrm",
      durationMinutes: null,
      distanceKm: null,
      offers: [],
      actions: [],
    };
  }
}

async function calculateLocalLeg(
  from: VerifiedTravelPlace,
  to: VerifiedTravelPlace,
  direction: "outbound" | "return",
  sequence: number,
  mode: ParticipantTransportMode,
  fetchedAt: string
): Promise<ParticipantTravelLeg> {
  const estimate = estimateParticipantLeg(from, to, mode);
  if (!estimate) {
    return {
      id: `${direction}-${sequence}-${from.sourceId}-${to.sourceId}`,
      direction,
      sequence,
      from,
      to,
      mode,
      status: "unavailable",
      geometry: null,
      geometrySource: null,
      providerSource: "local-transport-model",
      fetchedAt,
      expiresAt: null,
      durationMinutes: null,
      distanceKm: null,
      offers: [],
      actions: [],
    };
  }

  // OSRM is best-effort geometry only for car/walking. The ETA and distance shown
  // to the user always come from the deterministic local model above.
  let geometry: [number, number][] | null = null;
  let geometrySource: ParticipantTravelLeg["geometrySource"] = "estimated-line";
  let actions: ParticipantTravelLeg["actions"] = [];
  if (mode === "car" || mode === "walking") {
    const visual = await calculateOsrmLeg(from, to, mode);
    if (visual.geometry?.length) {
      geometry = visual.geometry;
      geometrySource = "osrm";
    }
    actions = visual.actions;
  }
  if (!geometry) {
    geometry = [from.coordinates, to.coordinates];
    if (mode === "flight") geometrySource = "semantic-flight";
  }

  return {
    id: `${direction}-${sequence}-${from.sourceId}-${to.sourceId}`,
    direction,
    sequence,
    from,
    to,
    mode,
    status: "ready",
    geometry,
    geometrySource,
    providerSource: estimate.source,
    fetchedAt,
    expiresAt: null,
    durationMinutes: estimate.durationMinutes,
    distanceKm: estimate.distanceKm,
    offers: [],
    actions,
  };
}

async function calculatePlanEvidence(input: {
  origin: VerifiedTravelPlace;
  destination: VerifiedTravelPlace;
  returnPlace: VerifiedTravelPlace;
  transit: VerifiedTravelPlace[];
  outboundAt: string;
  returnAt: string;
  mode: ParticipantTransportMode;
}) {
  const fetchedAt = new Date().toISOString();
  const expiresAt: string | null = null;
  const outboundPoints = [input.origin, ...input.transit, input.destination];
  const returnPoints = [input.destination, input.returnPlace];
  const legs: ParticipantTravelLeg[] = [];
  for (let index = 0; index < outboundPoints.length - 1; index += 1) {
    legs.push(await calculateLocalLeg(
      outboundPoints[index]!,
      outboundPoints[index + 1]!,
      "outbound",
      index,
      input.mode,
      fetchedAt
    ));
  }
  for (let index = 0; index < returnPoints.length - 1; index += 1) {
    legs.push(await calculateLocalLeg(
      returnPoints[index]!,
      returnPoints[index + 1]!,
      "return",
      index,
      input.mode,
      fetchedAt
    ));
  }
  const allReady = legs.length > 0 && legs.every((leg) => leg.status === "ready");
  // The plan-level estimate represents ARRIVAL to the trip (outbound only).
  // Return travel remains available as separate legs so UI/Alesya never confuse
  // round-trip totals with the time needed to arrive in Belarus.
  const outboundLegs = legs.filter((leg) => leg.direction === "outbound");
  const durations = outboundLegs.map((leg) => leg.durationMinutes).filter((value): value is number => value != null);
  const distances = outboundLegs.map((leg) => leg.distanceKm).filter((value): value is number => value != null);
  return {
    legs,
    allReady,
    fetchedAt,
    expiresAt,
    providerSource: Array.from(new Set(legs.map((leg) => leg.providerSource).filter(Boolean))).join(",") || null,
    estimatedDurationMinutes: outboundLegs.length > 0 && durations.length === outboundLegs.length ? durations.reduce((sum, value) => sum + value, 0) : null,
    estimatedDistanceKm: outboundLegs.length > 0 && distances.length === outboundLegs.length ? Math.round(distances.reduce((sum, value) => sum + value, 0) * 1000) / 1000 : null,
    providerOffer: {
      estimateLabel: "local-estimate",
      fetchedAt,
      expiresAt,
      legs: legs.map((leg) => ({
        id: leg.id,
        source: leg.providerSource,
        offers: leg.offers,
        actions: leg.actions,
      })),
    },
  };
}

export function participantPlanEvidenceStatus(
  legStatuses: ReadonlyArray<"ready" | "unavailable">,
  confirm: boolean
): ParticipantPlanStatus {
  if (legStatuses.length === 0 || legStatuses.some((status) => status !== "ready")) return "unavailable";
  return confirm ? "confirmed" : "draft";
}

async function targetMembership(tripId: string, membershipId: string): Promise<MemberTarget> {
  const target = await queryOne<MemberTarget>(
    `SELECT tm.membership_id, tm.user_id, u.name, u.avatar
     FROM trip_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.trip_id = $1 AND tm.membership_id = $2`,
    [tripId, membershipId]
  );
  if (!target) throw new ParticipantTransportError(404, "PARTICIPANT_NOT_FOUND", "Participant not found");
  return target;
}

export async function loadParticipantTransport(tripId: string): Promise<ParticipantTransportSnapshot> {
  const participants = await query<{
    membership_id: string;
    user_id: string;
    name: string;
    avatar: string | null;
    role: "organizer" | "member";
  }>(
    `SELECT tm.membership_id, tm.user_id, u.name, u.avatar, tm.role
     FROM trip_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.trip_id = $1
     ORDER BY CASE WHEN tm.role = 'organizer' THEN 0 ELSE 1 END, tm.joined_at ASC`,
    [tripId]
  );
  const rows = await query<PlanRow>(
    `SELECT p.*, u.name AS user_name, u.avatar AS user_avatar
     FROM participant_travel_plans p
     JOIN users u ON u.id = p.user_id
     JOIN trip_members tm ON tm.membership_id = p.membership_id AND tm.trip_id = p.trip_id
     WHERE p.trip_id = $1
     ORDER BY p.created_at ASC`,
    [tripId]
  );
  const plans = rows.map(mapPlanRow);
  return {
    participants: participants.map((participant) => ({
      membershipId: participant.membership_id,
      userId: participant.user_id,
      name: participant.name,
      avatar: participant.avatar,
      role: participant.role,
    })),
    plans,
    costs: plans.map((plan) => ({
      membershipId: plan.membershipId,
      userId: plan.userId,
      amount: plan.estimatedCost,
      currency: plan.currency,
      estimateLabel: plan.estimatedCost != null ? "manual-estimate" as const : "local-estimate" as const,
      source: plan.providerSource,
      fetchedAt: plan.providerFetchedAt,
      expiresAt: plan.providerExpiresAt,
      status: plan.status,
    })),
  };
}

async function assertDestinationStillExists(
  client: DbClient,
  tripId: string,
  stopId: string,
  expectedCoordinates: [number, number]
) {
  const result = await client.query<{ lat: string; lng: string }>(
    `SELECT lat, lng FROM route_stops
     WHERE trip_id = $1 AND id = $2 AND stop_type = 'attraction'`,
    [tripId, stopId]
  );
  const row = result.rows[0];
  const lat = Number(row?.lat);
  const lng = Number(row?.lng);
  if (
    !row ||
    !isCoordInBelarus(lat, lng) ||
    Math.abs(lat - expectedCoordinates[0]) > 0.000001 ||
    Math.abs(lng - expectedCoordinates[1]) > 0.000001
  ) {
    throw new ParticipantTransportError(409, "DESTINATION_CHANGED", "The selected route destination changed; choose it again");
  }
}

export async function saveParticipantTransport(input: {
  tripId: string;
  membershipId: string;
  actorUserId: string;
  actorRole: Exclude<TripRole, "outsider">;
  plan: SaveParticipantTravelPlanInput;
}): Promise<ParticipantTravelPlan> {
  const target = await targetMembership(input.tripId, input.membershipId);
  if (!canMutateParticipantPlan(input.actorRole, input.actorUserId, target.user_id)) {
    throw new ParticipantTransportError(403, "PARTICIPANT_PLAN_FORBIDDEN", "You can update only your own travel plan");
  }
  const outboundAt = new Date(input.plan.outboundAt);
  const returnAt = new Date(input.plan.returnAt);
  if (!Number.isFinite(outboundAt.getTime()) || !Number.isFinite(returnAt.getTime()) || returnAt <= outboundAt) {
    throw new ParticipantTransportError(400, "INVALID_TRAVEL_DATES", "Return must be after departure");
  }

  const destination = input.plan.destinationQuery?.trim()
    ? await resolveParticipantTravelPlace(input.plan.destinationQuery)
    : input.plan.destinationStopId
      ? await resolveRouteDestination(input.tripId, input.plan.destinationStopId)
      : (() => { throw new ParticipantTransportError(400, "DESTINATION_REQUIRED", "Enter the Belarus arrival city"); })();
  if (!isCoordInBelarus(destination.coordinates[0], destination.coordinates[1])) {
    throw new ParticipantTransportError(422, "DESTINATION_NOT_IN_BELARUS", "Arrival city must be in Belarus");
  }
  const origin = await resolveParticipantTravelPlace(input.plan.originQuery);
  const returnPlace = await resolveParticipantTravelPlace(input.plan.returnQuery?.trim() || input.plan.originQuery);
  const transit: VerifiedTravelPlace[] = [];
  for (const queryValue of input.plan.transitQueries) {
    transit.push(await resolveParticipantTravelPlace(queryValue));
  }
  if (input.plan.mode === "flight" && isDomesticBelarusFlight(origin, destination)) {
    throw new ParticipantTransportError(422, "DOMESTIC_FLIGHT_HIDDEN", "Domestic Belarus flights are not offered by default");
  }

  const evidence = await calculatePlanEvidence({
    origin,
    destination,
    returnPlace,
    transit,
    outboundAt: outboundAt.toISOString(),
    returnAt: returnAt.toISOString(),
    mode: input.plan.mode,
  });
  const status = participantPlanEvidenceStatus(
    evidence.legs.map((leg) => leg.status),
    input.plan.confirm
  );
  const currency = normalizeTransportCurrency(input.plan.currency);

  await withTransaction(async (client) => {
    const memberLock = await client.query(
      `SELECT 1 FROM trip_members WHERE trip_id = $1 AND membership_id = $2 FOR UPDATE`,
      [input.tripId, input.membershipId]
    );
    if (!memberLock.rowCount) {
      throw new ParticipantTransportError(404, "PARTICIPANT_NOT_FOUND", "Participant not found");
    }
    const existingResult = await client.query<{ id: string; revision: number; color_key: ParticipantColorKey }>(
      `SELECT id, revision, color_key FROM participant_travel_plans
       WHERE trip_id = $1 AND membership_id = $2 FOR UPDATE`,
      [input.tripId, input.membershipId]
    );
    const existing = existingResult.rows[0];
    if ((existing?.revision ?? 0) !== input.plan.revision) {
      throw new ParticipantTransportError(409, "PARTICIPANT_PLAN_REVISION_CONFLICT", "The travel plan was updated elsewhere");
    }

    const usedResult = await client.query<{ color_key: string }>(
      `SELECT color_key FROM participant_travel_plans
       WHERE trip_id = $1 AND membership_id <> $2`,
      [input.tripId, input.membershipId]
    );
    const colorKey = existing?.color_key ?? chooseParticipantColorKey(
      input.membershipId,
      new Set(usedResult.rows.map((row) => row.color_key))
    );
    const values = [
      input.tripId,
      input.membershipId,
      target.user_id,
      JSON.stringify(origin),
      JSON.stringify(destination),
      JSON.stringify(returnPlace),
      JSON.stringify(transit),
      outboundAt.toISOString(),
      returnAt.toISOString(),
      input.plan.mode,
      JSON.stringify(evidence.providerOffer),
      evidence.providerSource,
      evidence.fetchedAt,
      evidence.expiresAt,
      evidence.estimatedDurationMinutes,
      evidence.estimatedDistanceKm,
      input.plan.estimatedCost ?? null,
      currency,
      colorKey,
      status,
      JSON.stringify(evidence.legs),
    ];
    if (!existing) {
      await client.query(
        `INSERT INTO participant_travel_plans (
           id, trip_id, membership_id, user_id, origin_json, destination_json, return_json,
           transit_json, outbound_at, return_at, mode, provider_offer_json, provider_source,
           provider_fetched_at, provider_expires_at, estimated_duration_minutes,
           estimated_distance_km, estimated_cost, currency, color_key, status, revision, legs_json
         ) VALUES (
           $1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11,
           $12::jsonb, $13, $14, $15, $16, $17, $18, $19, $20, $21, 1, $22::jsonb
         )`,
        [uuid(), ...values]
      );
    } else {
      await client.query(
        `UPDATE participant_travel_plans SET
           user_id = $3, origin_json = $4::jsonb, destination_json = $5::jsonb,
           return_json = $6::jsonb, transit_json = $7::jsonb, outbound_at = $8,
           return_at = $9, mode = $10, provider_offer_json = $11::jsonb,
           provider_source = $12, provider_fetched_at = $13, provider_expires_at = $14,
           estimated_duration_minutes = $15, estimated_distance_km = $16,
           estimated_cost = $17, currency = $18, color_key = $19, status = $20,
           revision = revision + 1, legs_json = $21::jsonb, updated_at = now()
         WHERE trip_id = $1 AND membership_id = $2`,
        values
      );
    }
  });

  const snapshot = await loadParticipantTransport(input.tripId);
  const saved = snapshot.plans.find((plan) => plan.membershipId === input.membershipId);
  if (!saved) throw new ParticipantTransportError(409, "PARTICIPANT_PLAN_NOT_SAVED", "Travel plan was not saved");
  return saved;
}
