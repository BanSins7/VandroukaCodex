export const BELARUS_BOUNDS = {
  minLat: 51.2,
  maxLat: 56.3,
  minLng: 23.1,
  maxLng: 32.9,
} as const;

export const ALESYA_MAX_AUTOMATIC_STOPS = 4;
export const ALESYA_MAX_SUGGESTED_STOPS = 6;

export type AlesyaPolicyActionType =
  | "add-stop"
  | "add-transit-stop"
  | "remove-stop"
  | "set-dates"
  | "set-budget"
  | "set-transport"
  | "set-departure"
  | "rebuild-route";

export type AlesyaPolicyAction = {
  type: AlesyaPolicyActionType;
  payload: Record<string, unknown>;
  requiresConfirmation?: boolean;
};

export type AlesyaActionValidation =
  | { valid: true; normalized: AlesyaPolicyAction }
  | { valid: false; reason: string };

const TRANSPORTS = new Set(["walk", "public", "train", "bus", "car", "mixed", "flight"]);

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function validCoordinates(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === "number" && Number.isFinite(v));
}

export function isBelarusCoordinates(value: unknown): value is [number, number] {
  if (!validCoordinates(value)) return false;
  const [lat, lng] = value;
  return lat >= BELARUS_BOUNDS.minLat && lat <= BELARUS_BOUNDS.maxLat && lng >= BELARUS_BOUNDS.minLng && lng <= BELARUS_BOUNDS.maxLng;
}

export function validateAlesyaAction(action: unknown): AlesyaActionValidation {
  if (!action || typeof action !== "object") return { valid: false, reason: "Action is not an object" };
  const raw = action as { type?: unknown; payload?: unknown; requiresConfirmation?: unknown };
  const type = cleanString(raw.type) as AlesyaPolicyActionType;
  if (!type || !raw.payload || typeof raw.payload !== "object" || Array.isArray(raw.payload)) {
    return { valid: false, reason: "Action type or payload is missing" };
  }
  const payload = { ...(raw.payload as Record<string, unknown>) };
  const normalized: AlesyaPolicyAction = {
    type,
    payload,
    requiresConfirmation: raw.requiresConfirmation === true,
  };

  switch (type) {
    case "add-stop": {
      if (!cleanString(payload.name ?? payload.title)) return { valid: false, reason: "Tourist stop name is missing" };
      const coordinates = payload.coordinates ?? payload.coords;
      if (!isBelarusCoordinates(coordinates)) {
        return { valid: false, reason: "Tourist stops must have valid coordinates inside Belarus" };
      }
      if (payload.position !== undefined) {
        const position = payload.position;
        if (position !== "last" && (!Number.isInteger(position) || Number(position) < 0 || Number(position) > 79)) {
          return { valid: false, reason: "Route position is invalid" };
        }
      }
      return { valid: true, normalized };
    }
    case "add-transit-stop": {
      if (!cleanString(payload.name ?? payload.title ?? payload.city)) return { valid: false, reason: "Transit city is missing" };
      const coordinates = payload.coordinates ?? payload.coords;
      if (!validCoordinates(coordinates) || (coordinates[0] === 0 && coordinates[1] === 0)) {
        return { valid: false, reason: "Transit stop coordinates are invalid" };
      }
      return { valid: true, normalized: { ...normalized, requiresConfirmation: true } };
    }
    case "remove-stop":
      return cleanString(payload.name)
        ? { valid: true, normalized: { ...normalized, requiresConfirmation: true } }
        : { valid: false, reason: "Stop name is missing" };
    case "set-dates": {
      const start = cleanString(payload.startDate);
      const end = cleanString(payload.endDate);
      const startMs = Date.parse(`${start.slice(0, 10)}T00:00:00Z`);
      const endMs = Date.parse(`${end.slice(0, 10)}T00:00:00Z`);
      if (!start || !end || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
        return { valid: false, reason: "Trip dates are invalid or reversed" };
      }
      if ((endMs - startMs) / 86_400_000 > 60) return { valid: false, reason: "Trip cannot exceed 60 days" };
      return { valid: true, normalized };
    }
    case "set-budget": {
      const amount = Number(payload.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
        return { valid: false, reason: "Budget must be 0-1,000,000 BYN" };
      }
      payload.amount = Math.round(amount);
      payload.currency = cleanString(payload.currency).toUpperCase() || "BYN";
      return { valid: true, normalized };
    }
    case "set-transport": {
      const transport = cleanString(payload.transport).toLowerCase();
      if (!TRANSPORTS.has(transport)) return { valid: false, reason: "Unsupported transport mode" };
      payload.transport = transport;
      return { valid: true, normalized };
    }
    case "set-departure": {
      if (!cleanString(payload.label ?? payload.city)) return { valid: false, reason: "Departure is missing" };
      return { valid: true, normalized };
    }
    case "rebuild-route":
      return cleanString(payload.brief ?? payload.query)
        ? { valid: true, normalized: { ...normalized, requiresConfirmation: true } }
        : { valid: false, reason: "Route brief is missing" };
    default:
      return { valid: false, reason: `Unsupported action type: ${type}` };
  }
}

export function isBulkRouteMutation(message: string): boolean {
  const explicit = message.match(/\b(\d{1,3})\b/);
  return Boolean((explicit && Number(explicit[1]) > ALESYA_MAX_AUTOMATIC_STOPS) || /\b(много|кучу|побольше|many|all)\b/i.test(message));
}

export function isDynamicTravelRequest(message: string): boolean {
  return /отел|гостиниц|хостел|ресторан|кафе|азс|заправ|аптек|билет|рейс|расписан|цен|налич|работает|открыт|hotel|hostel|restaurant|cafe|flight|train|bus/i.test(message);
}

export function isUnsafeLiveSource(title: string, url?: string): boolean {
  const blob = `${title} ${url ?? ""}`.toLowerCase();
  return /протест|политик|выбор|войн|новост|news|wikipedia\.org|facebook\.com|instagram\.com|tiktok\.com/.test(blob);
}
