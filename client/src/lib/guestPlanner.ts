import { api } from "@/lib/apiClient";

export const GUEST_PLANNER_SESSION_KEY = "vandrouka.guest-planner.v1";
export const GUEST_PLANNER_IMPORT_KEY = "vandrouka.guest-planner.import.v1";
export const GUEST_PLANNER_STORAGE_VERSION = 1 as const;
export const GUEST_PLANNER_MAX_STORAGE_BYTES = 48 * 1_024;
const SESSION_TTL_MS = 6 * 60 * 60 * 1_000;

export type GuestPlannerLocale = "ru" | "en" | "be" | "zh";
export type GuestPlannerDestination = "belarus" | "minsk" | "minsk-region" | "brest-region" | "grodno-region" | "vitebsk-region" | "gomel-region" | "mogilev-region";
export type GuestPlannerInterest = "culture" | "nature" | "food" | "entertainment";

export type GuestPlannerForm = {
  draftId: string;
  departure: { label: string; country: string; city: string };
  destination: GuestPlannerDestination;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: number;
  interests: GuestPlannerInterest[];
  poiIds: string[];
  locale: GuestPlannerLocale;
};

export type GuestPlannerPlace = {
  id: string;
  name: string;
  names: Record<GuestPlannerLocale, string>;
  description: string;
  category: GuestPlannerInterest;
  rating: number | null;
  duration: string | null;
  coordinates: [number, number];
  city: string | null;
  region: string | null;
  entryFee: number | null;
  priceDetails: string | null;
  isFree: boolean;
  image: string | null;
  sourceUrl: string | null;
};

export type GuestRoutePreview = {
  status: "ready" | "degraded";
  geometry: [number, number][] | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  source: "osrm" | null;
  updatedAt: string;
  error: "ROUTING_PROVIDER_UNAVAILABLE" | "DEPARTURE_NOT_RESOLVED" | null;
  suggestedMode: "walk" | "drive";
};

export type GuestPlannerPreview = {
  draft: { token: string; expiresAt: string };
  plan: {
    departure: GuestPlannerForm["departure"] & { lat?: number; lng?: number };
    destination: GuestPlannerDestination;
    startDate: string;
    endDate: string;
    travelers: number;
    budget: number;
    currency: "BYN";
    places: GuestPlannerPlace[];
    route: GuestRoutePreview;
  };
};

export type GuestPlannerCatalogPage = {
  items: GuestPlannerPlace[];
  cities: string[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

type StoredPlannerSession = {
  version: typeof GUEST_PLANNER_STORAGE_VERSION;
  expiresAt: number;
  step: 1 | 2 | 3 | 4;
  form: GuestPlannerForm;
};

export type StoredGuestImport = {
  version: typeof GUEST_PLANNER_STORAGE_VERSION;
  expiresAt: string;
  token: string;
  summary: {
    startDate: string;
    endDate: string;
    budget: number;
    travelers: number;
    placeNames: string[];
  };
};

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

const DESTINATIONS = new Set<GuestPlannerDestination>(["belarus", "minsk", "minsk-region", "brest-region", "grodno-region", "vitebsk-region", "gomel-region", "mogilev-region"]);
const INTERESTS = new Set<GuestPlannerInterest>(["culture", "nature", "food", "entertainment"]);
const LOCALES = new Set<GuestPlannerLocale>(["ru", "en", "be", "zh"]);

function isPlannerForm(value: unknown): value is GuestPlannerForm {
  if (!value || typeof value !== "object") return false;
  const form = value as Partial<GuestPlannerForm>;
  const departure = form.departure as Partial<GuestPlannerForm["departure"]> | undefined;
  return isUuid(form.draftId)
    && !!departure
    && typeof departure.label === "string" && departure.label.length <= 160
    && typeof departure.country === "string" && departure.country.length <= 80
    && typeof departure.city === "string" && departure.city.length <= 120
    && DESTINATIONS.has(form.destination as GuestPlannerDestination)
    && isIsoDate(form.startDate) && isIsoDate(form.endDate)
    && Number.isInteger(form.travelers) && Number(form.travelers) >= 1 && Number(form.travelers) <= 8
    && Number.isInteger(form.budget) && Number(form.budget) >= 0 && Number(form.budget) <= 1_000_000
    && Array.isArray(form.interests) && form.interests.length <= 4 && form.interests.every((item) => INTERESTS.has(item))
    && Array.isArray(form.poiIds) && form.poiIds.length <= 5 && form.poiIds.every((item) => typeof item === "string" && item.length > 0 && item.length <= 160)
    && LOCALES.has(form.locale as GuestPlannerLocale);
}

export function parsePlannerSession(raw: string | null, now = Date.now()): StoredPlannerSession | null {
  if (!raw || byteLength(raw) > GUEST_PLANNER_MAX_STORAGE_BYTES) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredPlannerSession>;
    if (value.version !== GUEST_PLANNER_STORAGE_VERSION || ![1, 2, 3, 4].includes(Number(value.step))) return null;
    if (!Number.isFinite(value.expiresAt) || Number(value.expiresAt) <= now || Number(value.expiresAt) > now + SESSION_TTL_MS) return null;
    if (!isPlannerForm(value.form)) return null;
    return value as StoredPlannerSession;
  } catch {
    return null;
  }
}

export function savePlannerSession(step: 1 | 2 | 3 | 4, form: GuestPlannerForm): void {
  if (typeof window === "undefined") return;
  const raw = JSON.stringify({ version: GUEST_PLANNER_STORAGE_VERSION, expiresAt: Date.now() + SESSION_TTL_MS, step, form });
  if (byteLength(raw) > GUEST_PLANNER_MAX_STORAGE_BYTES) throw new Error("GUEST_PLANNER_STORAGE_TOO_LARGE");
  sessionStorage.setItem(GUEST_PLANNER_SESSION_KEY, raw);
}

export function loadPlannerSession(): StoredPlannerSession | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(GUEST_PLANNER_SESSION_KEY);
  const parsed = parsePlannerSession(raw);
  if (!parsed && raw) sessionStorage.removeItem(GUEST_PLANNER_SESSION_KEY);
  return parsed;
}

export function saveGuestImportDraft(preview: GuestPlannerPreview): void {
  if (typeof window === "undefined") return;
  const payload: StoredGuestImport = {
    version: GUEST_PLANNER_STORAGE_VERSION,
    expiresAt: preview.draft.expiresAt,
    token: preview.draft.token,
    summary: {
      startDate: preview.plan.startDate,
      endDate: preview.plan.endDate,
      budget: preview.plan.budget,
      travelers: preview.plan.travelers,
      placeNames: preview.plan.places.map((place) => place.name).slice(0, 5),
    },
  };
  const raw = JSON.stringify(payload);
  if (byteLength(raw) > GUEST_PLANNER_MAX_STORAGE_BYTES) throw new Error("GUEST_PLANNER_STORAGE_TOO_LARGE");
  sessionStorage.setItem(GUEST_PLANNER_IMPORT_KEY, raw);
}

export function parseGuestImportDraft(raw: string | null, now = Date.now()): StoredGuestImport | null {
  if (!raw || byteLength(raw) > GUEST_PLANNER_MAX_STORAGE_BYTES) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredGuestImport>;
    if (value.version !== GUEST_PLANNER_STORAGE_VERSION || typeof value.token !== "string" || value.token.length < 20 || value.token.length > 16 * 1_024) return null;
    const expiry = Date.parse(String(value.expiresAt ?? ""));
    if (!Number.isFinite(expiry) || expiry <= now) return null;
    const summary = value.summary;
    if (!summary || !isIsoDate(summary.startDate) || !isIsoDate(summary.endDate)) return null;
    if (!Number.isInteger(summary.budget) || Number(summary.budget) < 0 || Number(summary.budget) > 1_000_000) return null;
    if (!Number.isInteger(summary.travelers) || Number(summary.travelers) < 1 || Number(summary.travelers) > 8) return null;
    if (!Array.isArray(summary.placeNames) || summary.placeNames.length < 1 || summary.placeNames.length > 5 || summary.placeNames.some((item) => typeof item !== "string" || item.length > 160)) return null;
    return value as StoredGuestImport;
  } catch {
    return null;
  }
}

export function loadGuestImportDraft(): StoredGuestImport | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(GUEST_PLANNER_IMPORT_KEY);
  const parsed = parseGuestImportDraft(raw);
  if (!parsed && raw) sessionStorage.removeItem(GUEST_PLANNER_IMPORT_KEY);
  return parsed;
}

export function clearGuestPlannerDrafts(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(GUEST_PLANNER_SESSION_KEY);
  sessionStorage.removeItem(GUEST_PLANNER_IMPORT_KEY);
}

export async function fetchGuestPlannerCatalog(options: {
  destination: GuestPlannerDestination;
  interests: GuestPlannerInterest[];
  query: string;
  city: string;
  freeOnly: boolean;
  locale: GuestPlannerLocale;
}): Promise<GuestPlannerCatalogPage> {
  const params = new URLSearchParams({
    destination: options.destination,
    categories: options.interests.join(","),
    q: options.query.trim(),
    city: options.city.trim(),
    freeOnly: options.freeOnly ? "1" : "0",
    page: "1",
    limit: "24",
    locale: options.locale,
  });
  return api.get<GuestPlannerCatalogPage>(`/guest-planner/catalog?${params.toString()}`, { skipAuth: true });
}

export async function createGuestPlannerPreview(form: GuestPlannerForm): Promise<GuestPlannerPreview> {
  return api.post<GuestPlannerPreview>("/guest-planner/preview", form, { skipAuth: true, timeoutMs: 20_000 });
}
