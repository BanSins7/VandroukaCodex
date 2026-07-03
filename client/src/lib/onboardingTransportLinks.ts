/**
 * Onboarding / dashboard transport action resolver.
 *
 * Root-cause fix: never builds Yandex train/bus schedule links from raw
 * attraction titles. Each route segment is resolved into a transport node and
 * then mapped to one of:
 *   - `local-route`  — same-city segment (no train link; map/walking/taxi only)
 *   - `schedule`     — intercity train/bus, public URL built only from validated
 *                       city slugs (bookingUrls.ts); live schedule fetched
 *                       separately from `/api/transport/yandex/route`
 *   - `schedule-help`— intercity but no valid city code / no live schedule
 *                       returned; provider details shown, "Available with help"
 *   - `open-app`      — taxi / car via external provider
 *   - `help`          — unknown station/city or no transport node
 *   - `unavailable`   — fallback (no node, no date, missing data)
 *
 * No `fromName`/`toName` URL is ever emitted.
 *
 * Display vs resolver separation (card-UI fix):
 *   - `fromTitle` / `toTitle`  — real route point titles (POI / attraction /
 *     origin labels), used as the main card title. NEVER the resolved city.
 *   - `fromCity` / `toCity`   — resolver city, used for same-city detection,
 *     subtitle (`Local route · {city}`, `Train schedule · {fromCity} → {toCity}`)
 *     and for Yandex slug lookup. Never rendered as the main card title.
 *   - `displayTitle`          — `{fromTitle} → {toTitle}` for the card UI.
 *   - `displaySubtitleKey`    — i18n key for the short subtitle line.
 */

import {
  generateTransportBookingUrl,
} from "@/lib/bookingUrls";
import { buildKiwitaxiTransferAction } from "@/lib/kiwitaxiTransfer";
import {
  isSameCity,
  resolveTransportNode,
  type TransportNode,
} from "@/lib/transportNodeResolver";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type {
  TransportMode,
  TransportActionType,
  TransportScheduleOption,
  TravelDates,
} from "@/onboarding/onboardingTypes";

function safeDate(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : undefined;
}

function isFutureDate(value: string | undefined): boolean {
  if (!value) return false;
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parsed >= today;
}

/**
 * Build a Google Maps directions URL. Prefers coordinates (`lat,lng`) and
 * falls back to an encoded `${title}, ${city}` label. NEVER builds
 * `origin=Minsk&destination=Minsk`: when both ends collapse to the same bare
 * city and no coordinates/title are available, returns null so the caller
 * renders a safe "Available with our help" fallback instead of a useless link.
 */
function buildGoogleRouteUrl(
  from: { title: string; city?: string; coordinates?: CoordLike },
  to: { title: string; city?: string; coordinates?: CoordLike },
  travelmode: "driving" | "transit" = "driving",
): string | null {
  const originEnc = mapEndpoint(from);
  const destEnc = mapEndpoint(to);
  if (!originEnc || !destEnc) return null;
  if (sameBareCityOnly(originEnc, destEnc)) return null;
  const params = new URLSearchParams({
    api: "1",
    origin: originEnc,
    destination: destEnc,
    travelmode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

type CoordLike = { lat: number; lng: number } | [number, number] | number[] | undefined;

function hasCoords(c: CoordLike): c is { lat: number; lng: number } | [number, number] {
  if (!c) return false;
  if (Array.isArray(c)) {
    return c.length >= 2 && typeof c[0] === "number" && typeof c[1] === "number" && Number.isFinite(c[0]) && Number.isFinite(c[1]);
  }
  return typeof c.lat === "number" && typeof c.lng === "number" && Number.isFinite(c.lat) && Number.isFinite(c.lng);
}

function coordsToString(c: { lat: number; lng: number } | [number, number]): string {
  if (Array.isArray(c)) return `${c[0]},${c[1]}`;
  return `${c.lat},${c.lng}`;
}

function mapEndpoint(e: { title: string; city?: string; coordinates?: CoordLike }): string | null {
  if (hasCoords(e.coordinates)) return coordsToString(e.coordinates);
  const title = e.title?.trim();
  const city = e.city?.trim();
  if (!title && !city) return null;
  // Avoid emitting a bare identical city on both sides (e.g. "Minsk" + "Minsk").
  const parts = [title, city].filter((p) => p && p.trim()).filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function sameBareCityOnly(a: string, b: string): boolean {
  // Detect `origin=Minsk&destination=Minsk` (no extra parts beyond the city).
  // Coordinates ("lat,lng") never match this check.
  if (/,/.test(a) || /,/.test(b)) return false;
  if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(a) || /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(b)) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Extract the route point display title (real POI / origin / city name) from
 * the raw input. This MUST NOT collapse to the resolver city — it is the
 * human-facing card title. Prefers catalog localized name > displayName >
 * departure label > input label > resolver displayName.
 */
function extractPointTitle(raw: unknown, locale: string): string {
  if (raw == null) return "";
  if (typeof raw === "string") return raw.trim();
  if (typeof raw !== "object") return "";
  const obj = raw as Record<string, unknown>;
  const isCatalogObj =
    "nameKey" in obj && "category" in obj && typeof obj.nameKey === "string";
  if (isCatalogObj) {
    const place = obj as unknown as CatalogLocation;
    if (place.names) {
      const lang = locale && locale.startsWith("en") ? "en"
        : locale && locale.startsWith("be") ? "be"
        : locale && locale.startsWith("zh") ? "zh"
        : "ru";
      const loc = place.names[lang];
      if (loc && loc.trim()) return loc.trim();
    }
    const pick = place.displayName ?? place.nameEn ?? place.name ?? place.nameRu;
    if (pick && pick.trim()) return pick.trim();
  }
  // DepartureLocation / generic TransportPointInput
  const label = typeof obj.label === "string" ? obj.label.trim() : "";
  if (label) return label;
  const city = typeof obj.city === "string" ? obj.city.trim() : "";
  if (city) return city;
  return "";
}

function subtitleKey(actionType: TransportActionType, mode: TransportModeResolvable, same: boolean): string {
  if (same) return "onboarding.transportLocalRouteCity";
  if (actionType === "schedule") {
    return mode === "bus" ? "onboarding.transportBusScheduleCities"
      : mode === "train" ? "onboarding.transportTrainScheduleCities"
      : mode === "car" ? "onboarding.transportRouteByCarCities"
      : "onboarding.transportLocalRouteCity";
  }
  if (actionType === "schedule-help" || actionType === "help") return "onboarding.transportActionHelp";
  if (actionType === "unavailable") return "onboarding.transportReasonSelectDate";
  if (actionType === "local-route" || actionType === "map") return "onboarding.transportLocalRouteCity";
  if (actionType === "open-app") {
    return mode === "car" ? "onboarding.transportRouteByCarCities" : "onboarding.transportOpenExternal";
  }
  return "onboarding.transportActionHelp";
}

type TransportModeResolvable = "car" | "train" | "bus" | "taxi" | "mixed";

export type TransportModeResolved = Exclude<TransportMode, "mixed">;

/**
 * Map the central Kiwitaxi builder's action type (`"kiwitaxi" | "map" |
 * "help" | "unavailable"`) onto the onboarding-segment transport action type.
 * "kiwitaxi" and "map" are first-class actions types as of the taxi-link fix
 * (see onboardingTypes.ts). "help"/"unavailable" pass through unchanged.
 */
function mapTaxiActionType(
  type: "kiwitaxi" | "map" | "help" | "unavailable",
): TransportActionType {
  return type;
}

export interface TransportSegmentAction {
  fromLabel: string;
  toLabel: string;
  fromCity?: string;
  toCity?: string;
  /** Real route point titles (POI / attraction / origin), used for the card UI. */
  fromTitle: string;
  toTitle: string;
  /** `{fromTitle} → {toTitle}` for the card main title. */
  displayTitle: string;
  /** i18n key for the short subtitle line. */
  displaySubtitleKey: string;
  /** Whether both endpoints resolved to the same city. */
  isSameCity: boolean;
  actionType: TransportActionType;
  actionUrl: string | null;
  actionReasonKey?: string;
  actionReasonFallback?: string;
  dateRequired?: boolean;
  isValidLink: boolean;
}

/**
 * Synchronously classify a transport segment and produce its primary action.
 *
 * Side-effect-free and synchronous: it must be safe to call from render. Live
 * Yandex schedule data is fetched later via `fetchTransportSegmentSchedule`.
 *
 * @param mode       Onboarding transport mode (car/train/bus/taxi/mixed).
 * @param fromRaw    Route point label/origin/attraction on the "from" side.
 * @param toRaw      Route point label/origin/attraction on the "to" side.
 * @param travelDates Trip travel dates (segment day = departureDate || startDate).
 * @param locale     i18n locale ("ru"/"en"/"be"/"zh").
 */
export function resolveTransportSegmentAction(
  mode: TransportMode,
  fromRaw: unknown,
  toRaw: unknown,
  travelDates?: TravelDates | null,
  locale?: string,
): TransportSegmentAction {
  const lang = locale ?? "en";
  const fromNode = resolveTransportNode(fromRaw as TransportNode | string | null);
  const toNode = resolveTransportNode(toRaw as TransportNode | string | null);

  // Card UI titles: REAL route point names, never the resolver city.
  const fromTitleRaw = extractPointTitle(fromRaw, lang);
  const toTitleRaw = extractPointTitle(toRaw, lang);
  const fromTitle = fromTitleRaw || fromNode.displayName || fromNode.city || "";
  const toTitle = toTitleRaw || toNode.displayName || toNode.city || "";
  const displayTitle = fromTitle && toTitle ? `${fromTitle} → ${toTitle}` : (fromTitle || toTitle);

  // Resolver city for logic + subtitle.
  const fromCity = fromNode.city;
  const toCity = toNode.city;
  const same = isSameCity(fromNode, toNode);

  const segmentDate = safeDate(
    travelDates?.departureDate ?? travelDates?.startDate ?? null,
  );
  const hasFutureDate = isFutureDate(segmentDate);

  // Endpoint descriptor for the Google Maps car/map URL builder.
  const fromEndpoint = { title: fromTitle, city: fromCity, coordinates: fromNode.coordinates };
  const toEndpoint = { title: toTitle, city: toCity, coordinates: toNode.coordinates };

  if (mode === "car") {
    // Use coordinates when possible; fallback to title + city. Never same-city
    // bare duplicate. If a safe URL can't be built, fall to help instead of a
    // nonsense link.
    const url = buildGoogleRouteUrl(fromEndpoint, toEndpoint, "driving");
    const subtitleKey = same ? "onboarding.transportLocalRouteCity"
      : (url ? "onboarding.transportRouteByCarCities" : "onboarding.transportActionHelp");
    return {
      fromLabel: fromCity ?? fromTitle,
      toLabel: toCity ?? toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: subtitleKey,
      isSameCity: same,
      actionType: url ? "open-app" : "help",
      actionUrl: url,
      isValidLink: !!url,
      actionReasonKey: url ? undefined : "onboarding.transportReasonNotBuilt",
      actionReasonFallback: url ? undefined : "We could not build a valid route link",
    };
  }

  if (mode === "taxi") {
    // Root-cause fix: never build `kiwitaxi.com/.../search?from=$TITLE&to=$TITLE`.
    const taxiAction = buildKiwitaxiTransferAction(fromRaw, toRaw, lang);
    const subtitleKey = taxiAction.actionType === "map"
      ? "onboarding.transportLocalRouteCity"
      : taxiAction.actionType === "kiwitaxi" ? "onboarding.transportTransferProvider"
      : "onboarding.transportActionHelp";
    return {
      fromLabel: fromCity ?? fromTitle,
      toLabel: toCity ?? toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: subtitleKey,
      isSameCity: same,
      actionType: mapTaxiActionType(taxiAction.actionType),
      actionUrl: taxiAction.actionUrl,
      isValidLink: !!taxiAction.actionUrl,
      actionReasonKey: taxiAction.warningKey,
      actionReasonFallback: taxiAction.warningFallback,
    };
  }

  // Train / Bus path: same-city MUST NOT produce a train/bus schedule link.
  if (same) {
    const mapUrl = buildGoogleRouteUrl(fromEndpoint, toEndpoint, "transit");
    return {
      fromLabel: fromCity ?? fromTitle,
      toLabel: toCity ?? toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: "onboarding.transportLocalRouteCity",
      isSameCity: true,
      actionType: "local-route",
      actionUrl: mapUrl,
      isValidLink: !!mapUrl,
      actionReasonKey: "onboarding.transportReasonSameCity",
      actionReasonFallback: "This segment is better handled by local transport",
    };
  }

  if (!hasFutureDate) {
    return {
      fromLabel: fromCity ?? fromTitle,
      toLabel: toCity ?? toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: "onboarding.transportReasonSelectDate",
      isSameCity: false,
      actionType: "unavailable",
      actionUrl: null,
      isValidLink: false,
      dateRequired: true,
      actionReasonKey: "onboarding.transportReasonSelectDate",
      actionReasonFallback: "Select trip date first",
    };
  }

  if (!fromCity || !toCity) {
    return {
      fromLabel: fromCity ?? fromTitle,
      toLabel: toCity ?? toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: "onboarding.transportActionHelp",
      isSameCity: false,
      actionType: "help",
      actionUrl: null,
      isValidLink: false,
      actionReasonKey: "onboarding.transportReasonStationNotFound",
      actionReasonFallback: "Station/City not found — available with our help",
    };
  }

  // Intercity train/bus: build the validated-slug URL (becomes null if either
  // city has no slug → caller falls back to "schedule-help" / live Yandex fetch).
  const urlMode: "bus" | "train" = mode === "bus" ? "bus" : "train";
  const bookingUrl = generateTransportBookingUrl({
    mode: urlMode,
    from: fromCity,
    to: toCity,
    departDate: segmentDate,
    passengers: 1,
  });

  if (!bookingUrl) {
    const subKey = subtitleKey("schedule-help", urlMode, false);
    return {
      fromLabel: fromCity,
      toLabel: toCity,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: subKey,
      isSameCity: false,
      actionType: "schedule-help",
      actionUrl: null,
      isValidLink: false,
      actionReasonKey: "onboarding.transportReasonNotBuilt",
      actionReasonFallback: urlMode === "bus"
        ? "We could not build a valid bus schedule link"
        : "We could not build a valid schedule link",
      dateRequired: !hasFutureDate,
    };
  }

  const subKey = subtitleKey("schedule", urlMode, false);
  return {
    fromLabel: fromCity,
    toLabel: toCity,
    fromCity,
    toCity,
    fromTitle,
    toTitle,
    displayTitle,
    displaySubtitleKey: subKey,
    isSameCity: false,
    actionType: "schedule",
    actionUrl: bookingUrl,
    isValidLink: true,
  };
}

/**
 * Fetch live Yandex Rasp schedule for an intercity segment through the
 * server-side resolver. Caller is expected to have already classified the
 * segment via `resolveTransportSegmentAction` and only invoke this when the
 * action is `schedule` / `schedule-help`/unknown and same-city is false.
 *
 * Returns either schedule options or an error-state shape the UI can render
 * as "Schedule unavailable" / "No schedule options found".
 */
export async function fetchTransportSegmentSchedule(
  action: TransportSegmentAction,
  options: {
    date: string;
    mode?: "train" | "bus" | "suburban" | "mixed";
    lang?: string;
  },
): Promise<{
  options: TransportScheduleOption[];
  unavailable: boolean;
  warningKey?: string;
  warningFallback?: string;
}> {
  if (!action.fromCity || !action.toCity) {
    return {
      options: [],
      unavailable: true,
      warningKey: "onboarding.transportReasonStationNotFound",
      warningFallback: "Station/City not found — available with our help",
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    return {
      options: [],
      unavailable: true,
      warningKey: "onboarding.transportReasonSelectDate",
      warningFallback: "Select trip date first",
    };
  }

  const transportTypes = options.mode ?? (action.actionType === "schedule" ? "train" : "mixed");
  const params = new URLSearchParams({
    from: action.fromCity,
    to: action.toCity,
    date: options.date,
    transportTypes,
    lang: options.lang ?? "ru_RU",
  });

  try {
    const res = await fetch(`/api/transport/yandex/route?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });
    if (res.status === 503) {
      return {
        options: [],
        unavailable: true,
        warningKey: "onboarding.transportScheduleUnavailable",
        warningFallback: "Schedule unavailable",
      };
    }
    if (!res.ok) {
      return {
        options: [],
        unavailable: true,
        warningKey: "onboarding.transportNoScheduleFound",
        warningFallback: "No schedule options found",
      };
    }
    const data = (await res.json()) as {
      source?: "yandex-rasp";
      options?: TransportScheduleOption[];
      error?: string;
    };
    if (data.error || !Array.isArray(data.options) || data.options.length === 0) {
      return {
        options: [],
        unavailable: true,
        warningKey: "onboarding.transportNoScheduleFound",
        warningFallback: "No schedule options found",
      };
    }
    return { options: data.options, unavailable: false };
  } catch {
    return {
      options: [],
      unavailable: true,
      warningKey: "onboarding.transportScheduleUnavailable",
      warningFallback: "Schedule unavailable",
    };
  }
}
