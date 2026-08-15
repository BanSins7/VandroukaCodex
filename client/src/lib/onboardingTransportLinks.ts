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

import { getPublicApiBase } from "@/lib/backendUrl";
import { buildKiwitaxiTransferAction } from "@/lib/kiwitaxiTransfer";
import { generateTransportBookingUrl } from "@/lib/bookingUrls";
import { buildYandexMapsDirectionsUrl } from "@/lib/yandexMapsRoute";
import {
  isSameCity,
  resolveBusTransportNode,
  resolveTransportNode,
  type TransportNode,
} from "@/lib/transportNodeResolver";
import {
  getBestNavigationPoint,
  type NavEndpoint,
  type NavPoint,
} from "@/lib/navigationPoint";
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
 * Build a Google Maps directions URL from two navigation endpoints.
 * Coordinates (`lat,lng`) are preferred; otherwise the endpoint's text query
 * is URL-encoded. NEVER builds `origin=Minsk&destination=Minsk` (same bare
 * city): when both sides collapse to the same bare city and no
 * coordinates/title are available, returns null so the caller renders a safe
 * "Available with our help" fallback instead of a useless link.
 *
 * `dir_action=navigate` is added when BOTH ends are coordinates, so the Maps
 * app opens turn-by-turn navigation directly.
 */
function buildNavigationRouteUrl(
  from: NavEndpoint,
  to: NavEndpoint,
  travelmode: "driving" | "transit" = "driving",
): string | null {
  if (from.kind !== "coords" || to.kind !== "coords") return null;
  return buildYandexMapsDirectionsUrl(
    from.point,
    to.point,
    travelmode === "transit" ? "mt" : "auto",
  );
}

/**
 * Resolve a route point to its navigation endpoint. When the input is a
 * `CatalogLocation`, uses `getBestNavigationPoint` (access-point priority,
 * large-area awareness). Otherwise (DepartureLocation / placeholder object),
 * falls back to "POI title, city" text encoding if coordinates are missing.
 */
function resolveNavEndpoint(raw: unknown, fallbackTitle: string, city: string | undefined): NavEndpoint {
  if (isCatalogLike(raw)) {
    const nav = getBestNavigationPoint(raw as CatalogLocation);
    return { ...nav.endpoint } as NavEndpoint;
  }
  // Non-catalog input: prefer explicit coordinates, else text query.
  const obj = (raw as Record<string, unknown> | null) ?? {};
  const coords = readCoords(obj.coordinates);
  if (coords) {
    return { kind: "coords", source: "coordinates", point: coords } as NavEndpoint;
  }
  const title = (typeof obj.label === "string" ? obj.label.trim() : "") || fallbackTitle;
  const city_ = city || "";
  const q = [title, city_].filter(Boolean).join(", ");
  return { kind: "query", source: "query-fallback", query: q || fallbackTitle } as NavEndpoint;
}

function isCatalogLike(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "nameKey" in (value as Record<string, unknown>) &&
    "category" in (value as Record<string, unknown>)
  );
}

function readCoords(c: unknown): { lat: number; lng: number } | null {
  if (Array.isArray(c) && c.length >= 2 && typeof c[0] === "number" && typeof c[1] === "number") {
    return { lat: c[0], lng: c[1] };
  }
  if (c && typeof c === "object" && typeof (c as { lat?: number }).lat === "number" && typeof (c as { lng?: number }).lng === "number") {
    return { lat: (c as { lat: number }).lat, lng: (c as { lng: number }).lng };
  }
  return null;
}

/**
 * Aggregate navigation warnings from the two endpoints (when they came from
 * a catalog-aware resolve). Returns the most severe warning key/fallback.
 */
function pickNavWarning(from: NavPoint | null, to: NavPoint | null): { key?: string; fallback?: string } {
  const low = [from, to].find((n): n is NavPoint => !!n && (n.confidence === "low" || n.confidence === "medium") && !!n.warningKey);
  if (low) return { key: low.warningKey, fallback: low.warningFallback };
  return {};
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

interface BusSegmentInput {
  fromRaw: unknown;
  toRaw: unknown;
  fromTitle: string;
  toTitle: string;
  displayTitle: string;
  same: boolean;
  segmentDate: string | undefined;
  hasFutureDate: boolean;
  navFromEndpoint: NavEndpoint;
  navToEndpoint: NavEndpoint;
  navWarning: { key?: string; fallback?: string };
  toNavRaw: NavPoint | null;
}

/**
 * Resolve a single Bus-mode segment using the dedicated bus resolver
 * (resolveBusTransportNode + curated Belarus bus hub table).
 *
 * Outcomes (per spec):
 *   1. Same-city route       → actionType "local-route" / "map",
 *                              subtitle "Local route · {city}", Google Maps
 *                              transit/driving fallback URL.
 *   2. Valid intercity route → actionType "schedule", Yandex Rasp public
 *                              schedule URL (rasp.yandex.by/bus/…). Yandex
 *                              station codes are passed through so the
 *                              server-side resolver uses them when known.
 *   3. Unresolved/unsupported→ actionType "schedule-help" / "help", with a
 *                              clear reason in actionReasonKey/Fallback.
 *
 * Calls to /api/transport/yandex/route (live Yandex Rasp request) happen
 * later via `fetchTransportSegmentSchedule` — this function only classifies
 * the segment synchronously and builds the public URL.
 */
function resolveBusSegmentAction(input: BusSegmentInput): TransportSegmentAction {
  const {
    fromRaw, toRaw,
    fromTitle, toTitle,
    segmentDate, hasFutureDate,
    navFromEndpoint, navToEndpoint, navWarning, toNavRaw,
  } = input;

  const fromBusNode = resolveBusTransportNode(fromRaw);
  const toBusNode = resolveBusTransportNode(toRaw);

  // Card titles use REAL route point POI names, never the resolved hub.
  const fromFinalTitle = fromTitle || fromBusNode.originalPointTitle || fromBusNode.displayName || "";
  const toFinalTitle = toTitle || toBusNode.originalPointTitle || toBusNode.displayName || "";
  const finalDisplayTitle = fromFinalTitle && toFinalTitle
    ? `${fromFinalTitle} → ${toFinalTitle}`
    : (fromFinalTitle || toFinalTitle);

  // Re-check same-city using the bus resolver. The original generic-resolver
  // `same` flag may not know about a hub mapping; bus nodes keep their hub
  // title in `city`, so this is the authoritative check.
  const busSameCity =
    !!fromBusNode.city &&
    !!toBusNode.city &&
    fromBusNode.city.toLowerCase() === toBusNode.city.toLowerCase();

  const busHubMapping =
    fromBusNode.isNearestHubMapping === true || toBusNode.isNearestHubMapping === true;
  const fromHubTitle = fromBusNode.city ?? fromBusNode.displayName ?? fromFinalTitle;
  const toHubTitle = toBusNode.city ?? toBusNode.displayName ?? toFinalTitle;

  // DEV-only debug log (no production exposure). The runtime check + the
  // explicit `if` guard are sufficient; no eslint-disable needed since this
  // is a deliberate dev-only instrumentation block.
  if (typeof process !== "undefined" && process.env?.NODE_ENV === "development") {
    console.debug("[bus-mode]", {
      from: { original: fromFinalTitle, hub: fromBusNode.city, confidence: fromBusNode.confidence, yandexCode: fromBusNode.yandexCode ?? null },
      to: { original: toFinalTitle, hub: toBusNode.city, confidence: toBusNode.confidence, yandexCode: toBusNode.yandexCode ?? null },
      sameCity: busSameCity,
      hasFutureDate,
      hubMapping: busHubMapping,
    });
  }

  // 1. Same-city bus route → local map route (no Yandex intercity bus).
  if (busSameCity) {
    const mapUrl = buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "transit")
      ?? buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "driving");
    const subKey = "onboarding.transportLocalRouteCity";
    return {
      fromLabel: fromHubTitle,
      toLabel: toHubTitle,
      fromCity: fromBusNode.city,
      toCity: toBusNode.city,
      fromTitle: fromFinalTitle,
      toTitle: toFinalTitle,
      displayTitle: finalDisplayTitle,
      displaySubtitleKey: subKey,
      isSameCity: true,
      actionType: "local-route",
      actionProvider: mapUrl ? "yandex-maps" : "none",
      actionUrl: mapUrl,
      isValidLink: !!mapUrl,
      isValidPrimaryAction: !!mapUrl,
      actionReasonKey: "onboarding.transportReasonSameCity",
      actionReasonFallback: "This segment is better handled by local transport",
      navWarningKey: navWarning.key,
      navPointType: toNavRaw?.source,
      fromBusHubTitle: fromHubTitle,
      toBusHubTitle: toHubTitle,
      busHubMapping,
      _debug: { resolvedBy: "bus-segment-same-city", sameCity: true },
    };
  }

  // Always resolve a secondary Google Maps route for schedule-unavailable bus
  // segments (secondary fallback, labelled "Open map route"). Never primary.
  const busMapFallback = buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "driving");

  // 2. Missing/invalid date (date required before schedule fetch).
  if (!hasFutureDate || !segmentDate) {
    return {
      fromLabel: fromHubTitle,
      toLabel: toHubTitle,
      fromCity: fromBusNode.city,
      toCity: toBusNode.city,
      fromTitle: fromFinalTitle,
      toTitle: toFinalTitle,
      displayTitle: finalDisplayTitle,
      displaySubtitleKey: "onboarding.transportReasonSelectDate",
      isSameCity: false,
      actionType: "unavailable",
      actionProvider: "none",
      actionUrl: null,
      secondaryActionUrl: busMapFallback,
      secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
      isValidLink: false,
      isValidPrimaryAction: true,
      dateRequired: true,
      actionReasonKey: "onboarding.transportReasonSelectDate",
      actionReasonFallback: "Select trip date first",
      fromBusHubTitle: fromHubTitle,
      toBusHubTitle: toHubTitle,
      busHubMapping,
      fromStationCode: fromBusNode.yandexCode ?? null,
      toStationCode: toBusNode.yandexCode ?? null,
      _debug: { resolvedBy: "bus-segment-no-date", sameCity: false },
    };
  }

  // 3. Unresolved endpoints (no bus hub found near either side) → help.
  //    Only happens AFTER real resolution attempts (including curated mapping
  //    and nearest-hub heuristic) have failed — never a premature fallback.
  if (!fromBusNode.canQueryYandexBus && !toBusNode.canQueryYandexBus) {
    return {
      fromLabel: fromHubTitle,
      toLabel: toHubTitle,
      fromCity: fromBusNode.city,
      toCity: toBusNode.city,
      fromTitle: fromFinalTitle,
      toTitle: toFinalTitle,
      displayTitle: finalDisplayTitle,
      displaySubtitleKey: "onboarding.transportActionHelp",
      isSameCity: false,
      actionType: "help",
      actionProvider: "none",
      actionUrl: null,
      secondaryActionUrl: busMapFallback,
      secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
      isValidLink: false,
      isValidPrimaryAction: true,
      actionReasonKey: "onboarding.transportNoBusScheduleFound",
      actionReasonFallback: "No bus schedule was found between the nearest reliable hubs.",
      fromBusHubTitle: fromHubTitle,
      toBusHubTitle: toHubTitle,
      busHubMapping,
      fromStationCode: fromBusNode.yandexCode ?? null,
      toStationCode: toBusNode.yandexCode ?? null,
      _debug: { resolvedBy: "bus-segment-both-unresolved" },
    };
  }
  if (!fromBusNode.canQueryYandexBus || !toBusNode.canQueryYandexBus) {
    // One side resolved (hub), the other not — manual station selection with
    // a clear reason. Map fallback is secondary only.
    const missingSide = !fromBusNode.canQueryYandexBus ? "from" : "to";
    return {
      fromLabel: fromHubTitle,
      toLabel: toHubTitle,
      fromCity: fromBusNode.city,
      toCity: toBusNode.city,
      fromTitle: fromFinalTitle,
      toTitle: toFinalTitle,
      displayTitle: finalDisplayTitle,
      displaySubtitleKey: "onboarding.transportBusScheduleNearestHub",
      isSameCity: false,
      actionType: "station-selection-needed",
      actionProvider: "none",
      actionUrl: null,
      secondaryActionUrl: busMapFallback,
      secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
      isValidLink: false,
      isValidPrimaryAction: true,
      actionReasonKey: missingSide === "from"
        ? "onboarding.transportBusStationNotFoundFrom"
        : "onboarding.transportBusStationNotFoundTo",
      actionReasonFallback: missingSide === "from"
        ? "No reliable bus station found near origin"
        : "No reliable bus station found near destination",
      fromBusHubTitle: fromHubTitle,
      toBusHubTitle: toHubTitle,
      busHubMapping,
      fromStationCode: fromBusNode.yandexCode ?? null,
      toStationCode: toBusNode.yandexCode ?? null,
      _debug: { resolvedBy: "bus-segment-one-unresolved", sameCity: false },
    };
  }

  // Intercity bus with verified Yandex codes. Do not invent a public slug.
  // The client fetches normalized options through the server-side API.
  return {
    fromLabel: fromHubTitle,
    toLabel: toHubTitle,
    fromCity: fromBusNode.city,
    toCity: toBusNode.city,
    fromTitle: fromFinalTitle,
    toTitle: toFinalTitle,
    displayTitle: finalDisplayTitle,
    displaySubtitleKey: busHubMapping
      ? "onboarding.transportBusScheduleNearestHub"
      : "onboarding.transportBusScheduleCities",
    isSameCity: false,
    actionType: "bus-schedule",
    actionProvider: "yandex-rasp",
    actionUrl: null,
    secondaryActionUrl: busMapFallback,
    secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
    isValidLink: false,
    isValidPrimaryAction: true,
    fromBusHubTitle: fromHubTitle,
    toBusHubTitle: toHubTitle,
    busHubMapping,
    fromStationCode: fromBusNode.yandexCode ?? null,
    toStationCode: toBusNode.yandexCode ?? null,
    _debug: { resolvedBy: "bus-segment-yandex-codes", yandexTransportType: "bus" },
  };
}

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
  /** Primary action URL — MUST match the actionType rules. */
  actionUrl: string | null;
  /** Secondary/tertiary action URL (e.g. map route fallback for Bus/Train schedule-unavailable). */
  secondaryActionUrl?: string | null;
  /** i18n key for the secondary action label. */
  secondaryActionLabelKey?: string;
  /** Strict action-model provider: "yandex-rasp" (train/bus schedule),
   *  "yandex-travel" (flight), "google-maps" (car / local-route),
   *  or "none" (schedule-unavailable/help). */
  actionProvider?: "yandex-rasp" | "yandex-travel" | "yandex-maps" | "google-maps" | "none";
  actionReasonKey?: string;
  actionReasonFallback?: string;
  dateRequired?: boolean;
  isValidLink: boolean;
  /** Whether the primary actionUrl is a valid, safe URL per the action model. */
  isValidPrimaryAction: boolean;
  /** i18n key for a navigation/access-point warning shown under the action. */
  navWarningKey?: string;
  /** Type of the chosen navigation endpoint (e.g. "parking", "query-fallback"). */
  navPointType?: string;
  /** Bus-mode resolved node titles (e.g. "Minsk", "Dzerzhinsk") — used in
   * subtitle when the card POI title differs from the resolved bus hub.
   * Kept for the subtitle interpolation when hub mapping is in use. */
  fromBusHubTitle?: string;
  toBusHubTitle?: string;
  /** True when either bus endpoint is a 'nearest city' hub mapping for a
   * rural/nature POI — subtitle uses 'nearest hub' formatting. */
  busHubMapping?: boolean;
  /** Yandex station code (when known from curated table) — passed to server. */
  fromStationCode?: string | null;
  toStationCode?: string | null;
  /** Debug metadata for the resolver (not rendered). */
  _debug?: {
    resolvedBy?: string;
    sameCity?: boolean;
    yandexCalled?: boolean;
    yandexTransportType?: "train" | "bus";
    responseCount?: number;
  };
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

  // Resolve navigation endpoints for the car/map URL builder. Catalog inputs
  // use getBestNavigationPoint (access-point priority, large-area aware).
  const fromNavRaw = isCatalogLike(fromRaw) ? getBestNavigationPoint(fromRaw as CatalogLocation) : null;
  const toNavRaw = isCatalogLike(toRaw) ? getBestNavigationPoint(toRaw as CatalogLocation) : null;
  const navFromEndpoint = fromNavRaw?.endpoint ?? resolveNavEndpoint(fromRaw, fromTitle, fromCity);
  const navToEndpoint = toNavRaw?.endpoint ?? resolveNavEndpoint(toRaw, toTitle, toCity);
  const navWarning = pickNavWarning(fromNavRaw, toNavRaw);

  if (mode === "flight") {
    const url = generateTransportBookingUrl({
      mode: "flight",
      from: fromCity || fromTitle,
      to: toCity || toTitle,
      departDate: segmentDate,
      passengers: 1,
    });
    return {
      fromLabel: fromNode.displayName || fromCity || fromTitle,
      toLabel: toNode.displayName || toCity || toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: url ? "onboarding.transportFlightSchedule" : "onboarding.transportActionHelp",
      isSameCity: same,
      actionType: url ? "book" : "schedule-help",
      actionUrl: url,
      actionProvider: url ? "yandex-travel" : "none",
      isValidLink: Boolean(url),
      isValidPrimaryAction: Boolean(url),
      dateRequired: !segmentDate,
    };
  }

  if (mode === "car") {
    // Use the best navigation point (coords preferred, query fallback for
    // low-confidence large areas). Never same-city bare duplicate. If a safe
    // URL can't be built, fall to help instead of a nonsense link.
    const url = buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "driving");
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
      actionProvider: url ? "yandex-maps" : "none",
      actionUrl: url,
      isValidLink: !!url,
      isValidPrimaryAction: !!url,
      actionReasonKey: url ? undefined : "onboarding.transportReasonNotBuilt",
      actionReasonFallback: url ? undefined : "We could not build a valid route link",
      navWarningKey: navWarning.key,
      navPointType: toNavRaw?.source,
      _debug: { resolvedBy: "car-mode" },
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
      actionProvider: taxiAction.actionType === "kiwitaxi" ? "none" : taxiAction.actionType === "map" ? "google-maps" : "none",
      actionUrl: taxiAction.actionUrl,
      isValidLink: !!taxiAction.actionUrl,
      isValidPrimaryAction: !!taxiAction.actionUrl,
      actionReasonKey: taxiAction.warningKey,
      actionReasonFallback: taxiAction.warningFallback,
      _debug: { resolvedBy: "taxi-mode" },
    };
  }

  // ── BUS MODE ────────────────────────────────────────────────────────────
  // Bus mode uses the dedicated bus resolver + curated bus hub table so that
  // natural POIs (Dzerzhinskaya Hill, Naliboki Forest, Novogrudok Castle Hill
  // Viewpoint, Sporovsky Reserve, Zvanets Reserve, Warbler Ecotrail) map to
  // their nearest practical bus hub instead of unconditionally falling back
  // to "Available with our help".
  if (mode === "mixed") {
    const mapFallback = buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "transit");
    if (same) {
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
        actionProvider: mapFallback ? "yandex-maps" : "none",
        actionUrl: mapFallback,
        isValidLink: !!mapFallback,
        isValidPrimaryAction: !!mapFallback,
        actionReasonKey: "onboarding.transportUsesLocalTransport",
        navWarningKey: navWarning.key,
        navPointType: toNavRaw?.source,
        _debug: { resolvedBy: "mixed-segment-same-city" },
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
        actionProvider: "none",
        actionUrl: null,
        secondaryActionUrl: mapFallback,
        secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
        isValidLink: false,
        isValidPrimaryAction: true,
        dateRequired: true,
        actionReasonKey: "onboarding.transportReasonSelectDate",
        actionReasonFallback: "Select trip date first",
        _debug: { resolvedBy: "mixed-segment-no-date" },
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
        actionType: "station-selection-needed",
        actionProvider: "none",
        actionUrl: null,
        secondaryActionUrl: mapFallback,
        secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
        isValidLink: false,
        isValidPrimaryAction: true,
        actionReasonKey: "onboarding.transportReasonStationNotFound",
        actionReasonFallback: "Station/City not found — available with our help",
        _debug: { resolvedBy: "mixed-segment-no-city" },
      };
    }

    return {
      fromLabel: fromCity,
      toLabel: toCity,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: "onboarding.transportYandexSchedules",
      isSameCity: false,
      actionType: "schedule",
      actionProvider: "yandex-rasp",
      actionUrl: null,
      secondaryActionUrl: mapFallback,
      secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
      isValidLink: false,
      isValidPrimaryAction: true,
      _debug: { resolvedBy: "mixed-segment-yandex-api" },
    };
  }

  if (mode === "bus") {
    return resolveBusSegmentAction({
      fromRaw,
      toRaw,
      fromTitle,
      toTitle,
      displayTitle,
      same,
      segmentDate,
      hasFutureDate,
      navFromEndpoint,
      navToEndpoint,
      navWarning,
      toNavRaw,
    });
  }

  // ── TRAIN MODE (and unknown → train fallback) ────────────────────────────
  // Train path: same-city MUST NOT produce a train schedule link.
  const trainMapFallback = buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "driving");

  if (same) {
    const mapUrl = buildNavigationRouteUrl(navFromEndpoint, navToEndpoint, "transit");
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
      actionProvider: mapUrl ? "yandex-maps" : "none",
      actionUrl: mapUrl,
      isValidLink: !!mapUrl,
      isValidPrimaryAction: !!mapUrl,
      actionReasonKey: "onboarding.transportTrainNotUsefulSameCity",
      actionReasonFallback: "Train is not useful inside one city.",
      navWarningKey: navWarning.key,
      navPointType: toNavRaw?.source,
      _debug: { resolvedBy: "train-segment-same-city", sameCity: true },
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
      actionProvider: "none",
      actionUrl: null,
      secondaryActionUrl: trainMapFallback,
      secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
      isValidLink: false,
      isValidPrimaryAction: true,
      dateRequired: true,
      actionReasonKey: "onboarding.transportReasonSelectDate",
      actionReasonFallback: "Select trip date first",
      _debug: { resolvedBy: "train-segment-no-date", sameCity: false },
    };
  }

  if (!fromCity || !toCity) {
    // No reliable railway station / city resolved for one or both sides.
    // This is the natural-POI train case — we never use Google Maps as the
    // primary train schedule link; user picks stations manually instead.
    const missingSide = !fromCity ? "from" : "to";
    return {
      fromLabel: fromCity ?? fromTitle,
      toLabel: toCity ?? toTitle,
      fromCity,
      toCity,
      fromTitle,
      toTitle,
      displayTitle,
      displaySubtitleKey: "onboarding.transportTrainScheduleNearestStation",
      isSameCity: false,
      actionType: "station-selection-needed",
      actionProvider: "none",
      actionUrl: null,
      secondaryActionUrl: trainMapFallback,
      secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
      isValidLink: false,
      isValidPrimaryAction: true,
      actionReasonKey: missingSide === "from"
        ? "onboarding.transportRailwayStationNotFoundFrom"
        : "onboarding.transportRailwayStationNotFoundTo",
      actionReasonFallback: missingSide === "from"
        ? "No reliable railway station found near origin"
        : "No reliable railway station found near destination",
      _debug: { resolvedBy: "train-segment-no-city", sameCity: false },
    };
  }

  // Intercity train: query Yandex server-side. Never manufacture public slugs.
  return {
    fromLabel: fromCity,
    toLabel: toCity,
    fromCity,
    toCity,
    fromTitle,
    toTitle,
    displayTitle,
    displaySubtitleKey: "onboarding.transportTrainScheduleCities",
    isSameCity: false,
    actionType: "train-schedule",
    actionProvider: "yandex-rasp",
    actionUrl: null,
    secondaryActionUrl: trainMapFallback,
    secondaryActionLabelKey: "onboarding.transportActionOpenMapRoute",
    isValidLink: false,
    isValidPrimaryAction: true,
    _debug: { resolvedBy: "train-segment-yandex-api", yandexTransportType: "train" },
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
 *
 * Bus mode is dispatched through the server route with `mode=bus` (server
 * maps that to Yandex `transport_types=bus`). `fromStationCode` /
 * `toStationCode` from the bus resolver are passed through when available so
 * the server uses the curated Yandex station codes directly (no per-render
 * station lookup needed).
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
  if (!action.fromCity && !action.fromStationCode) {
    return {
      options: [],
      unavailable: true,
      warningKey: "onboarding.transportReasonStationNotFound",
      warningFallback: "Station/City not found — available with our help",
    };
  }
  if (!action.toCity && !action.toStationCode) {
    return {
      options: [],
      unavailable: true,
      warningKey: "onboarding.transportBusStationNotFound",
      warningFallback: "No reliable bus station found near destination",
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

  // Determine server transport_types param.
  // - options.mode wins when explicitly provided (caller knows mode).
  // - otherwise action.actionType === "schedule" implies a Yandex schedule
  //   attempt; bus sends `bus`, train sends `train`, mixed/unresolved sends
  //   `train,bus,suburban` so the server can pick the best corridor.
  let transportTypes: string;
  if (options.mode) {
    transportTypes = options.mode;
  } else if (["schedule", "train-schedule", "bus-schedule"].includes(action.actionType)) {
    // We don't know the mode from action alone when caller omitted mode —
    // pass mixed and let the server filter by station resolution. But if the
    // segment carries bus station codes, send bus.
    transportTypes = action.fromStationCode || action.toStationCode
      ? "bus"
      : "train";
  } else {
    transportTypes = "train,bus,suburban";
  }

  const params = new URLSearchParams({
    from: action.fromCity ?? "",
    to: action.toCity ?? "",
    date: options.date,
    transportTypes,
    lang: options.lang ?? "ru_RU",
  });
  if (action.fromStationCode) params.set("fromStationCode", action.fromStationCode);
  if (action.toStationCode) params.set("toStationCode", action.toStationCode);

  try {
    const res = await fetch(`${getPublicApiBase()}/transport/yandex/route?${params.toString()}`, {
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
        warningFallback: "No bus schedule options found",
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
        warningFallback: "No bus schedule options found",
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

// ── Strict action model validator ─────────────────────────────────────────────

/**
 * Validate a TransportSegmentAction against the strict transport action model.
 *
 * Rules:
 *   - actionType=schedule (train/bus) → actionUrl must be Yandex Rasp/Travel,
 *     never Google Maps / Google Search; provider must be "yandex-rasp".
 *   - actionType=schedule-help / station-selection-needed / help / unavailable
 *     → actionUrl MUST be null (no primary link). A Google Maps route MAY be
 *     the *secondary* action (secondaryActionUrl), labelled "Open map route".
 *   - actionType=local-route / open-app / car-map-route → actionUrl must be a
 *     Google Maps directions URL (car/local map primary — allowed).
 *   - Action URLs (any mode) must NEVER contain google.com/search,
 *     fromName=, toName=, or travel.yandex.ru/trains/search.
 *   - Bus/Train schedules must NEVER contain a raw POI/attraction word in
 *     from/to slug fields (museum/castle/fortress/pushcha/reserve/…).
 *
 * Returns { valid: boolean; errors: string[] }
 */
export function validateTransportAction(action: TransportSegmentAction): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  const hasGoogleMapsDriving = action.actionUrl
    && /google\.com\/maps\/dir/.test(action.actionUrl)
    && /travelmode=driving/.test(action.actionUrl);
  const hasGoogleMapsTransit = action.actionUrl
    && /google\.com\/maps\/dir/.test(action.actionUrl)
    && /travelmode=transit/.test(action.actionUrl);
  const hasGoogleSearch = action.actionUrl && /google\.com\/search/.test(action.actionUrl);
  const isYandexTrain = action.actionUrl && /travel\.yandex\.ru\/trains\//.test(action.actionUrl);
  const isYandexBus = action.actionUrl && /rasp\.yandex\.by\/bus\//.test(action.actionUrl);
  const hasFromNameToName = action.actionUrl
    && (/fromName=|toName=|\/trains\/search/i.test(action.actionUrl));

  // Rule: schedule-help / station-selection-needed / help / unavailable → primary actionUrl MUST be null
  const unavailableTypes: TransportActionType[] = [
    "schedule-help",
    "station-selection-needed",
    "help",
    "unavailable",
  ];
  if (unavailableTypes.includes(action.actionType)) {
    if (action.actionUrl) {
      errors.push(
        `actionType="${action.actionType}" must NOT have a primary actionUrl, got: ${action.actionUrl}`,
      );
    }
    if (action.actionProvider && action.actionProvider !== "none") {
      errors.push(
        `actionType="${action.actionType}" provider must be "none", got "${action.actionProvider}"`,
      );
    }
    // Secondary map URL is allowed — but it must NOT itself be a Yandex schedule.
    if (action.secondaryActionUrl && /rasp\.yandex\.by|travel\.yandex\.ru/.test(action.secondaryActionUrl)) {
      errors.push(
        `secondaryActionUrl for "${action.actionType}" must not be a Yandex schedule link: ${action.secondaryActionUrl}`,
      );
    }
  }

  // Rule: schedule → actionUrl MUST be Yandex; provider must be yandex-rasp;
  // Google Maps/Google Search driving/transit must never be the primary.
  if (["schedule", "train-schedule", "bus-schedule"].includes(action.actionType)) {
    if (hasGoogleMapsDriving || hasGoogleMapsTransit) {
      errors.push(
        `actionType="schedule" must NOT use Google Maps as primary: ${action.actionUrl}`,
      );
    }
    if (hasGoogleSearch) {
      errors.push(
        `actionType="schedule" must NOT use Google Search: ${action.actionUrl}`,
      );
    }
    // Normalized schedule options are rendered in-app; no public URL required.
    if (action.actionProvider && action.actionProvider !== "yandex-rasp") {
      errors.push(
        `actionType="schedule" provider must be "yandex-rasp", got "${action.actionProvider}"`,
      );
    }
  }

  // Rule: local-route / open-app / map / car-map-route → approved map URL.
  if (["local-route", "open-app", "map", "car-map-route"].includes(action.actionType)) {
    if (action.actionUrl && !/(?:google\.com\/maps\/dir|yandex\.ru\/maps\/)/.test(action.actionUrl)) {
      errors.push(
        `actionType="${action.actionType}" URL must be an approved map directions URL: ${action.actionUrl}`,
      );
    }
  }

  // Rule: any action URL must NEVER contain google.com/search, fromName/toName, trains/search.
  if (hasGoogleSearch) {
    errors.push(`actionUrl must not be a Google Search link: ${action.actionUrl}`);
  }
  if (hasFromNameToName) {
    errors.push(
      `actionUrl must not contain fromName=/toName= or trains/search: ${action.actionUrl}`,
    );
  }

  // Rule: Bus/Train schedule URLs must never carry raw POI/attraction words in
  // the slug fields. Best-effort regex covering the demo + spec routes.
  if (action.actionUrl && (isYandexTrain || isYandexBus)) {
    const slugPoison =
      /(museum|castle|fortress|pushcha|reserve|forest|hill|viewpoint|ecotrail|warbler|naliboki|sporov|zvanets|dzerzhinskaya|industrial)/i;
    if (slugPoison.test(action.actionUrl)) {
      errors.push(
        `Yandex schedule URL contains a raw POI/attraction word: ${action.actionUrl}`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}
