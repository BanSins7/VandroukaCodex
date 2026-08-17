import type { ParticipantTransportMode, VerifiedTravelPlace } from "./participantTransport.js";

export type RouteTransportMode = "drive" | "bus" | "train" | "flight" | "walk" | "transit";
export type LocalTransportEstimateSource =
  | "local-road-model"
  | "local-bus-model"
  | "local-rail-graph"
  | "local-rail-model"
  | "local-transit-model"
  | "local-walk-model"
  | "local-flight-model";

export type LocalTransportEstimate = {
  distanceKm: number;
  durationMinutes: number;
  source: LocalTransportEstimateSource;
  via: string[];
};

export type LocalTransportPoint = { lat: number; lon: number };
type RailNode = { id: string; name: string; lat: number; lon: number };
type RailEdge = { from: string; to: string; minutes: number; distanceKm: number };

const RAIL_NODES: RailNode[] = [
  { id: "minsk", name: "Минск", lat: 53.9006, lon: 27.5590 },
  { id: "molodechno", name: "Молодечно", lat: 54.3136, lon: 26.8517 },
  { id: "lida", name: "Лида", lat: 53.8874, lon: 25.3027 },
  { id: "grodno", name: "Гродно", lat: 53.6694, lon: 23.8131 },
  { id: "baranovichi", name: "Барановичи", lat: 53.1327, lon: 26.0139 },
  { id: "brest", name: "Брест", lat: 52.0976, lon: 23.7341 },
  { id: "orsha", name: "Орша", lat: 54.5071, lon: 30.4110 },
  { id: "vitebsk", name: "Витебск", lat: 55.1904, lon: 30.2049 },
  { id: "mogilev", name: "Могилёв", lat: 53.9007, lon: 30.3314 },
  { id: "zhlobin", name: "Жлобин", lat: 52.8926, lon: 30.0240 },
  { id: "gomel", name: "Гомель", lat: 52.4345, lon: 30.9754 },
  { id: "polotsk", name: "Полоцк", lat: 55.4879, lon: 28.7856 },
];

const RAIL_EDGES: RailEdge[] = [
  { from: "minsk", to: "molodechno", minutes: 80, distanceKm: 78 },
  { from: "molodechno", to: "lida", minutes: 100, distanceKm: 110 },
  { from: "lida", to: "grodno", minutes: 105, distanceKm: 112 },
  { from: "minsk", to: "baranovichi", minutes: 105, distanceKm: 145 },
  { from: "baranovichi", to: "brest", minutes: 135, distanceKm: 205 },
  { from: "minsk", to: "orsha", minutes: 135, distanceKm: 210 },
  { from: "orsha", to: "vitebsk", minutes: 100, distanceKm: 85 },
  { from: "orsha", to: "mogilev", minutes: 90, distanceKm: 85 },
  { from: "mogilev", to: "zhlobin", minutes: 105, distanceKm: 120 },
  { from: "zhlobin", to: "gomel", minutes: 65, distanceKm: 95 },
  { from: "minsk", to: "zhlobin", minutes: 150, distanceKm: 215 },
  { from: "molodechno", to: "polotsk", minutes: 180, distanceKm: 205 },
  { from: "polotsk", to: "vitebsk", minutes: 105, distanceKm: 110 },
];

function haversineKm(a: LocalTransportPoint, b: LocalTransportPoint): number {
  const radius = 6371;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return radius * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function roadDistanceKm(directKm: number): number {
  if (directKm <= 2) return directKm * 1.08;
  if (directKm <= 25) return directKm * 1.18;
  if (directKm <= 120) return directKm * 1.15;
  return directKm * 1.12;
}

function driveMinutes(distanceKm: number): number {
  if (distanceKm <= 5) return (distanceKm / 28) * 60 + 4;
  if (distanceKm <= 25) return (distanceKm / 42) * 60 + 6;
  if (distanceKm <= 80) return (distanceKm / 58) * 60 + 8;
  if (distanceKm <= 180) return (distanceKm / 67) * 60 + 10;
  return (distanceKm / 73) * 60 + 12;
}

function busStopOverhead(distanceKm: number): number {
  if (distanceKm <= 50) return 6;
  if (distanceKm <= 150) return 12;
  if (distanceKm <= 300) return 22;
  return 32;
}

function nearestRailNode(point: LocalTransportPoint): { node: RailNode; distanceKm: number } | null {
  let best: { node: RailNode; distanceKm: number } | null = null;
  for (const node of RAIL_NODES) {
    const distanceKm = haversineKm(point, node);
    if (!best || distanceKm < best.distanceKm) best = { node, distanceKm };
  }
  return best;
}

function railShortestPath(fromId: string, toId: string): { minutes: number; distanceKm: number; labels: string[] } | null {
  if (fromId === toId) return { minutes: 0, distanceKm: 0, labels: [] };
  const nodeById = new Map(RAIL_NODES.map((node) => [node.id, node]));
  const adjacency = new Map<string, Array<{ to: string; minutes: number; distanceKm: number }>>();
  for (const edge of RAIL_EDGES) {
    adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), { to: edge.to, minutes: edge.minutes, distanceKm: edge.distanceKm }]);
    adjacency.set(edge.to, [...(adjacency.get(edge.to) ?? []), { to: edge.from, minutes: edge.minutes, distanceKm: edge.distanceKm }]);
  }
  const distances = new Map<string, number>([[fromId, 0]]);
  const railKm = new Map<string, number>([[fromId, 0]]);
  const previous = new Map<string, string>();
  const pending = new Set(RAIL_NODES.map((node) => node.id));
  while (pending.size > 0) {
    let current: string | null = null;
    let currentDistance = Number.POSITIVE_INFINITY;
    for (const id of pending) {
      const value = distances.get(id) ?? Number.POSITIVE_INFINITY;
      if (value < currentDistance) {
        current = id;
        currentDistance = value;
      }
    }
    if (!current || !Number.isFinite(currentDistance)) break;
    pending.delete(current);
    if (current === toId) break;
    for (const edge of adjacency.get(current) ?? []) {
      if (!pending.has(edge.to)) continue;
      const candidate = currentDistance + edge.minutes;
      if (candidate < (distances.get(edge.to) ?? Number.POSITIVE_INFINITY)) {
        distances.set(edge.to, candidate);
        railKm.set(edge.to, (railKm.get(current) ?? 0) + edge.distanceKm);
        previous.set(edge.to, current);
      }
    }
  }
  const minutes = distances.get(toId);
  if (minutes == null || !Number.isFinite(minutes)) return null;
  const pathIds: string[] = [];
  let cursor = toId;
  while (cursor !== fromId) {
    pathIds.unshift(cursor);
    const prev = previous.get(cursor);
    if (!prev) return null;
    cursor = prev;
  }
  pathIds.unshift(fromId);
  return {
    minutes,
    distanceKm: railKm.get(toId) ?? 0,
    labels: pathIds.slice(1, -1).map((id) => nodeById.get(id)?.name).filter((name): name is string => Boolean(name)),
  };
}

function estimateTrain(from: LocalTransportPoint, to: LocalTransportPoint, directKm: number): LocalTransportEstimate {
  const originNode = nearestRailNode(from);
  const destinationNode = nearestRailNode(to);
  if (originNode && destinationNode && originNode.distanceKm <= 45 && destinationNode.distanceKm <= 45) {
    const graph = railShortestPath(originNode.node.id, destinationNode.node.id);
    if (graph && graph.minutes > 0) {
      const accessKm = originNode.distanceKm + destinationNode.distanceKm;
      return {
        distanceKm: round3(graph.distanceKm + accessKm),
        durationMinutes: Math.max(15, Math.round(graph.minutes + (accessKm / 35) * 60 + (accessKm > 3 ? 12 : 0))),
        source: "local-rail-graph",
        via: graph.labels,
      };
    }
  }
  const railKm = directKm * (directKm <= 80 ? 1.2 : 1.12);
  return {
    distanceKm: round3(railKm),
    durationMinutes: Math.max(20, Math.round((railKm / 70) * 60 + 20)),
    source: "local-rail-model",
    via: [],
  };
}

export function estimateLocalTransportBetweenCoordinates(
  fromPoint: LocalTransportPoint,
  toPoint: LocalTransportPoint,
  mode: RouteTransportMode
): LocalTransportEstimate | null {
  const directKm = haversineKm(fromPoint, toPoint);
  if (!Number.isFinite(directKm) || directKm <= 0) return null;

  if (mode === "walk") {
    const distanceKm = directKm * 1.05;
    return { distanceKm: round3(distanceKm), durationMinutes: Math.max(2, Math.round((distanceKm / 4.8) * 60)), source: "local-walk-model", via: [] };
  }
  if (mode === "train") return estimateTrain(fromPoint, toPoint, directKm);
  if (mode === "flight") {
    return { distanceKm: round3(directKm), durationMinutes: Math.max(55, Math.round((directKm / 650) * 60 + 90)), source: "local-flight-model", via: [] };
  }

  const distanceKm = roadDistanceKm(directKm);
  const carMinutes = driveMinutes(distanceKm);
  if (mode === "bus") {
    return { distanceKm: round3(distanceKm), durationMinutes: Math.max(8, Math.round(carMinutes * 1.18 + busStopOverhead(distanceKm))), source: "local-bus-model", via: [] };
  }
  if (mode === "transit") {
    return { distanceKm: round3(distanceKm), durationMinutes: Math.max(8, Math.round(carMinutes * 1.12 + 12)), source: "local-transit-model", via: [] };
  }
  return { distanceKm: round3(distanceKm), durationMinutes: Math.max(3, Math.round(carMinutes)), source: "local-road-model", via: [] };
}

export function estimateParticipantLeg(
  from: VerifiedTravelPlace,
  to: VerifiedTravelPlace,
  mode: ParticipantTransportMode
): LocalTransportEstimate | null {
  const routeMode: RouteTransportMode =
    mode === "walking" ? "walk" : mode === "car" ? "drive" : mode;
  return estimateLocalTransportBetweenCoordinates(
    { lat: from.coordinates[0], lon: from.coordinates[1] },
    { lat: to.coordinates[0], lon: to.coordinates[1] },
    routeMode
  );
}
