import { format } from "date-fns";
import { be, enUS, ru, zhCN } from "date-fns/locale";
import type { TFunction } from "i18next";
import { getAttractionById } from "@/constants/attractions";
import { catalogCleanName } from "@/lib/catalogLocations";
import { normalizeAppLocale } from "@/lib/dateUtils";
import type { GroupMessage, Trip } from "@/store/tripsStore";

export const TRIP_SUMMARY_MARKER = "__trip_summary__";

const LEGACY_TRIP_CREATED_TEXTS = new Set([
  "Поездка создана",
  TRIP_SUMMARY_MARKER,
]);

const DATE_FNS_LOCALES = { ru, en: enUS, be, zh: zhCN } as const;

/** Relative keys under tripWorkspace.chat.tripSummary — pass t from useTranslation keyPrefix. */
export type TripSummaryT = TFunction;

export interface TripSummaryRow {
  id: string;
  label: string;
  value: string;
  hint?: string;
}

export interface TripSummaryAlesyaItem {
  id: string;
  label: string;
  prompt: string;
}

export interface TripSummaryCardModel {
  tripName: string;
  title: string;
  subtitle: string;
  rows: TripSummaryRow[];
  alesyaTitle: string;
  alesyaHint: string;
  alesyaItems: TripSummaryAlesyaItem[];
}

function stopName(stop: unknown): string | null {
  if (!stop || typeof stop !== "object") return null;
  const s = stop as { name?: string; title?: string; label?: string; placeId?: string };
  if (s.placeId) {
    const place = getAttractionById(s.placeId);
    if (place?.name) return place.name;
  }
  return catalogCleanName(s.name ?? s.title ?? s.label ?? null, s.placeId);
}

function collectRouteStops(trip: Trip, language: string): string[] {
  const names: string[] = [];
  const useEn = language.startsWith("en");

  for (const p of trip.route?.points ?? []) {
    if (p.name?.trim()) names.push(catalogCleanName(p.name.trim(), p.id));
  }
  for (const p of trip.routePoints ?? []) {
    if (p.name?.trim()) {
      const name = catalogCleanName(p.name.trim(), p.id);
      if (!names.includes(name)) names.push(name);
    }
  }
  for (const stop of trip.creationState?.routePlanning?.selectedRouteStops ?? []) {
    if (stop && typeof stop === "object" && "placeId" in stop && typeof stop.placeId === "string") {
      const place = getAttractionById(stop.placeId);
      const label = useEn ? place?.nameEn || place?.name : place?.name;
      if (label && !names.includes(label)) {
        names.push(label);
        continue;
      }
    }
    const fromStop = stopName(stop);
    if (fromStop && !names.includes(fromStop)) names.push(fromStop);
  }

  if (names.length === 0 && trip.route?.destination?.trim()) {
    names.push(trip.route.destination.trim());
  }

  return names;
}

function resolveTravelDate(value: string | null | undefined): Date | null {
  if (!value?.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const autoMatch = value.match(/^auto\s+\+(\d+)\s+days?$/i);
  if (autoMatch) {
    const parsed = new Date();
    parsed.setHours(0, 0, 0, 0);
    parsed.setDate(parsed.getDate() + Number(autoMatch[1]));
    return parsed;
  }
  return null;
}

function formatTravelDates(
  trip: Trip,
  t: TripSummaryT,
  language: string
): { value: string; hint?: string } {
  const cs = trip.creationState?.travelDates;
  const locale = DATE_FNS_LOCALES[normalizeAppLocale(language)];

  const start =
    resolveTravelDate(trip.startDate) ??
    resolveTravelDate(cs?.departureDate ?? null);
  const end =
    resolveTravelDate(trip.endDate) ??
    resolveTravelDate(cs?.returnDate ?? null);

  if (!start && !end) {
    return { value: t("notSpecified", "Not set yet") };
  }

  const fmt = (date: Date) => format(date, "d MMM yyyy", { locale });
  const value =
    start && end
      ? `${fmt(start)} — ${fmt(end)}`
      : start
        ? t("fromDate", "From {{date}}", { date: fmt(start) })
        : t("untilDate", "Until {{date}}", { date: fmt(end!) });

  if (cs?.flexibleDates) {
    return {
      value,
      hint: t("flexibleDates", "Flexible dates"),
    };
  }

  if (start && end) {
    const nights = Math.max(
      0,
      Math.round((end.getTime() - start.getTime()) / 86400000)
    );
    if (nights >= 0) {
      return {
        value,
        hint: t("duration", "{{days}} days · {{nights}} nights", {
          days: nights + 1,
          nights,
        }),
      };
    }
  }

  return { value };
}

function formatDeparture(trip: Trip, t: TripSummaryT, tRoot: TFunction): string {
  const departure = trip.creationState?.departureLocation;
  if (!departure?.label?.trim() && !departure?.city?.trim()) {
    return t("notSpecified", "Not set yet");
  }

  const isGeo =
    departure.source === "browser-geolocation" ||
    departure.source === "geocode";

  if (isGeo) {
    const city = departure.city?.trim() || departure.label.split(",")[0]?.trim();
    const myLocation = tRoot("tripWorkspace.route.myLocation", "MY LOCATION");
    return city ? `${myLocation} · ${city}` : myLocation;
  }

  return departure.label?.trim() || departure.city?.trim() || t("notSpecified", "Not set yet");
}

function formatTransport(trip: Trip, t: TripSummaryT): string {
  const mode = trip.creationState?.transport?.preferredTransport?.trim();
  if (!mode) return t("notSpecified", "Not set yet");
  return t(`transportModes.${mode}`, mode);
}

function formatGoal(trip: Trip, tRoot: TFunction): string {
  const goal = trip.creationState?.selectedTripGoal?.trim();
  const customGoal = trip.creationState?.customTripGoal?.trim();
  if (!goal && !customGoal) return tRoot("tripWorkspace.chat.tripSummary.notSpecified", "Not set yet");

  const preset = goal
    ? tRoot(`onboarding.tripGoal${goal.charAt(0).toUpperCase() + goal.slice(1)}`, goal)
    : "";
  return customGoal ? `${preset}: ${customGoal}` : preset;
}

function formatBudget(trip: Trip, t: TripSummaryT): string | null {
  const cs = trip.creationState;
  if (cs?.budgetMode === "no-budget") return null;
  if (cs?.budgetAmount && cs.budgetAmount > 0) {
    return t("budgetValue", "~{{amount}} {{currency}}", {
      amount: cs.budgetAmount.toLocaleString(),
      currency: cs.budgetCurrency ?? "BYN",
    });
  }
  if (trip.totalBudget > 0) {
    return t("budgetTracked", "{{amount}} {{currency}} tracked", {
      amount: trip.totalBudget.toLocaleString(),
      currency: trip.currency ?? "BYN",
    });
  }
  return null;
}

function formatRouteStops(stops: string[], t: TripSummaryT): string {
  if (stops.length === 0) {
    return t("routeEmpty", "Add stops in Route — Alesya will update the summary");
  }
  if (stops.length <= 4) return stops.join(" → ");
  const head = stops.slice(0, 3).join(" → ");
  return t("routeMore", "{{route}} and {{count}} more", {
    route: head,
    count: stops.length - 3,
  });
}

function readAlesyaItems(t: TripSummaryT): TripSummaryAlesyaItem[] {
  const raw = t("alesyaItems", { returnObjects: true, defaultValue: [] });
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const row = item as { label?: string; prompt?: string };
      if (!row.label?.trim() || !row.prompt?.trim()) return null;
      return {
        id: `alesya-${index}`,
        label: row.label.trim(),
        prompt: row.prompt.trim(),
      };
    })
    .filter(Boolean) as TripSummaryAlesyaItem[];
}

export function buildTripSummaryCardModel(
  trip: Trip,
  t: TripSummaryT,
  tRoot: TFunction,
  language: string
): TripSummaryCardModel {
  const stops = collectRouteStops(trip, language);
  const dates = formatTravelDates(trip, t, language);
  const budget = formatBudget(trip, t);

  const rows: TripSummaryRow[] = [
    {
      id: "departure",
      label: t("departure", "From"),
      value: formatDeparture(trip, t, tRoot),
    },
    {
      id: "route",
      label: t("route", "Route"),
      value: formatRouteStops(stops, t),
    },
    {
      id: "dates",
      label: t("dates", "Dates"),
      value: dates.value,
      hint: dates.hint,
    },
    {
      id: "transport",
      label: t("transport", "Transport"),
      value: formatTransport(trip, t),
    },
    {
      id: "goal",
      label: t("goal", "Trip goal"),
      value: formatGoal(trip, tRoot),
    },
  ];

  if (budget) {
    rows.push({
      id: "budget",
      label: t("budget", "Budget"),
      value: budget,
    });
  }

  return {
    tripName: trip.name,
    title: t("title", "Trip overview"),
    subtitle: t("subtitle", "Key details for «{{name}}»", { name: trip.name }),
    rows,
    alesyaTitle: t("alesyaTitle", "What you can ask Alesya"),
    alesyaHint: t(
      "alesyaHint",
      "Tap a topic or tag @Alesya in chat — she'll suggest hotels, food, routes, transport, and budget options."
    ),
    alesyaItems: readAlesyaItems(t),
  };
}

export function isTripSummarySystemMessage(message: GroupMessage): boolean {
  if (message.type !== "system" || message.deleted) return false;
  if (message.attachments?.some((a) => a.type === "trip-summary")) return true;
  if (LEGACY_TRIP_CREATED_TEXTS.has(message.text.trim())) return true;
  if (/^trip created/i.test(message.text.trim())) return true;
  return false;
}

export function buildGuestTripSummaryMessage(tripId: string): GroupMessage {
  return {
    id: `${tripId}-trip-summary`,
    userId: "system",
    userName: "System",
    text: TRIP_SUMMARY_MARKER,
    timestamp: new Date().toISOString(),
    type: "system",
    attachments: [{ type: "trip-summary" }],
  };
}
