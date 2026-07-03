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
 */

import {
  generateTransportBookingUrl,
} from "@/lib/bookingUrls";
import { buildKiwitaxiTransferAction } from "@/lib/kiwitaxiTransfer";
import {
  isSameCity,
  resolveTransportNode,
  selectTransportDisplayNames,
  type TransportNode,
} from "@/lib/transportNodeResolver";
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

function buildGoogleRouteUrl(from: string, to: string, travelmode: "driving" | "transit" = "driving") {
  const params = new URLSearchParams({
    api: "1",
    origin: from,
    destination: to,
    travelmode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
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
  actionType: TransportActionType;
  actionUrl: string | null;
  actionReasonKey?: string;
  actionReasonFallback?: string;
  dateRequired?: boolean;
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
  const fromNode = resolveTransportNode(fromRaw as TransportNode | string | null);
  const toNode = resolveTransportNode(toRaw as TransportNode | string | null);
  const { from: fromLabel, to: toLabel } = selectTransportDisplayNames(fromNode, toNode);

  const segmentDate = safeDate(
    travelDates?.departureDate ?? travelDates?.startDate ?? null,
  );
  const hasFutureDate = isFutureDate(segmentDate);

  if (mode === "car") {
    return {
      fromLabel,
      toLabel,
      fromCity: fromNode.city,
      toCity: toNode.city,
      actionType: "open-app",
      actionUrl: buildGoogleRouteUrl(fromLabel, toLabel, "driving"),
    };
  }

  if (mode === "taxi") {
    // Root-cause fix: never build `kiwitaxi.com/.../search?from=$TITLE&to=$TITLE`
    // (the live site 404s and no from→to deeplink format exists). The validated
    // central builder returns one of:
    //   "kiwitaxi"  -> generic landing page (when both ends are city/airport-grade
    //                  and not same-city)
    //   "map"       -> same-city pair (Google Maps route; no fake Kiwitaxi link)
    //   "help"      -> low-confidence endpoint (no link)
    //   "unavailable" -> nothing resolvable
    const taxiAction = buildKiwitaxiTransferAction(fromRaw, toRaw, locale ?? "ru");
    return {
      fromLabel,
      toLabel,
      fromCity: fromNode.city,
      toCity: toNode.city,
      actionType: mapTaxiActionType(taxiAction.actionType),
      actionUrl: taxiAction.actionUrl,
      actionReasonKey: taxiAction.warningKey,
      actionReasonFallback: taxiAction.warningFallback,
    };
  }

  // Train / Bus path: same-city MUST NOT produce a train link.
  if (isSameCity(fromNode, toNode)) {
    return {
      fromLabel,
      toLabel,
      fromCity: fromNode.city,
      toCity: toNode.city,
      actionType: "local-route",
      actionUrl: buildGoogleRouteUrl(fromLabel, toLabel, "transit"),
      actionReasonKey: "onboarding.transportReasonSameCity",
      actionReasonFallback: "Same city route — use local transport",
    };
  }

  if (!hasFutureDate) {
    return {
      fromLabel,
      toLabel,
      fromCity: fromNode.city,
      toCity: toNode.city,
      actionType: "unavailable",
      actionUrl: null,
      dateRequired: true,
      actionReasonKey: "onboarding.transportReasonSelectDate",
      actionReasonFallback: "Select trip date first",
    };
  }

  if (!fromNode.city || !toNode.city) {
    return {
      fromLabel,
      toLabel,
      fromCity: fromNode.city,
      toCity: toNode.city,
      actionType: "help",
      actionUrl: null,
      actionReasonKey: "onboarding.transportReasonStationNotFound",
      actionReasonFallback: "Station/City not found — available with our help",
    };
  }

  // Intercity train/bus: build the validated-slug URL (becomes null if either
  // city has no slug → caller must fall back to "schedule-help").
  const urlMode = mode === "bus" ? "bus" : "train";
  const bookingUrl = generateTransportBookingUrl({
    mode: urlMode,
    from: fromNode.city,
    to: toNode.city,
    departDate: segmentDate,
    passengers: 1,
  });

  if (!bookingUrl) {
    return {
      fromLabel,
      toLabel,
      fromCity: fromNode.city,
      toCity: toNode.city,
      actionType: "schedule-help",
      actionUrl: null,
      actionReasonKey: "onboarding.transportReasonNotBuilt",
      actionReasonFallback: "We could not build a valid schedule link",
      dateRequired: !hasFutureDate,
    };
  }

  return {
    fromLabel,
    toLabel,
    fromCity: fromNode.city,
    toCity: toNode.city,
    actionType: "schedule",
    actionUrl: bookingUrl,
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
