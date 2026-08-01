import type { ParticipantColorKey, ParticipantTravelPlan } from "@/types/participantTransport";

export const PARTICIPANT_MAP_COLORS: Record<ParticipantColorKey, string> = {
  indigo: "#4338ca",
  amber: "#b45309",
  teal: "#0f766e",
  magenta: "#be185d",
  sky: "#0369a1",
  lime: "#4d7c0f",
  violet: "#7e22ce",
  coral: "#c2410c",
};

const PATTERNS: Record<ParticipantColorKey, string | undefined> = {
  indigo: undefined,
  amber: "12 7",
  teal: "3 7",
  magenta: "16 5 3 5",
  sky: "7 5",
  lime: "2 5",
  violet: "14 4 2 4",
  coral: "9 3 2 3",
};

const WEIGHTS: Record<ParticipantColorKey, number> = {
  indigo: 4,
  amber: 5,
  teal: 6,
  magenta: 4,
  sky: 5,
  lime: 6,
  violet: 4,
  coral: 5,
};

export function participantMapLineStyle(colorKey: ParticipantColorKey, unavailable: boolean) {
  return {
    color: PARTICIPANT_MAP_COLORS[colorKey],
    dashArray: unavailable ? "2 9" : PATTERNS[colorKey],
    weight: WEIGHTS[colorKey],
    opacity: unavailable ? 0.5 : 0.9,
  };
}

export function participantMapPoints(plans: ReadonlyArray<ParticipantTravelPlan>) {
  const seen = new Set<string>();
  return plans.flatMap((plan) => plan.legs.flatMap((leg) => [leg.from, leg.to])).flatMap((place) => {
    const [lat, lng] = place.coordinates;
    const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || seen.has(key)) return [];
    seen.add(key);
    return [{ coordinates: [lat, lng] as [number, number] }];
  });
}
