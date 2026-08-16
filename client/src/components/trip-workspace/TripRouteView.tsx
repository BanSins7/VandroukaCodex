"use client";

import dynamic from "next/dynamic";
import {
  Banknote,
  MapPin,
  BedDouble,
  Bus,
  Car,
  ChevronDown,
  Clock3,
  Download,
  FileSpreadsheet,
  ExternalLink,
  Footprints,
  Map as MapIcon,
  MoreHorizontal,
  Plane,
  Plus,
  Sparkles,
  Train,
  Trash2,
  Utensils,
  X,
  List,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Avatar, AvatarGroup, Badge, Button, Input, Modal, SafeImage, Loader } from "@/components/ui";
import {
  getLegModeOptions,
  type RouteLeg,
  type RouteLegMode,
  type RouteStop,
} from "@/types/tripRoute";
import { exportTripRoutePlanToExcel, exportTripRoutePlanToPDF, type TripRoutePlanExport } from "@/lib/pdfExport";
import { api } from "@/lib/apiClient";
import { formatDisplayDate } from "@/lib/dateUtils";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { catalogCleanName } from "@/lib/catalogLocations";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useTripRoute, saveLocationSelections, saveTripRoute, useTripLocations } from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { onTripSyncMany } from "@/lib/tripSyncBus";
import { buildRoutePlanFromPlaces } from "@/lib/tripLocationRouteSync";
import { materializeOnboardingRoute } from "@/lib/materializeOnboardingRoute";
import { tripDurationDaysFromTrip } from "@/lib/tripTravelDates";
import {
  buildExternalMapPlaceUrl,
  buildExternalMapRouteUrl,
  type ExternalMapProvider,
} from "@/lib/externalMapLinks";
import { buildYandexMapsRouteSearchUrl } from "@/lib/yandexMapsRoute";
import {
  buildOriginLegSegments,
  buildOriginStop,
  computeLegMetrics,
  enrichRouteLegsWithRouting,
  ORIGIN_STOP_ID,
  type OriginLegSegment,
} from "@/lib/routeLegRouting";
import { TripRouteSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripRouteView.module.scss";

const TripRouteMap = dynamic(
  () => import("./TripRouteMap").then((m) => ({ default: m.TripRouteMap })),
  { ssr: false, loading: () => <Loader className={styles.mapLoading} /> }
);

interface TripRouteViewProps {
  tripId: string;
}

function rebuildLegsForStops(nextStops: RouteStop[], currentLegs: RouteLeg[]): RouteLeg[] {
  const legByPair = new Map(currentLegs.map((leg) => [`${leg.fromStopId}:${leg.toStopId}`, leg]));
  return nextStops.slice(0, -1).map((stop, index) => {
    const next = nextStops[index + 1]!;
    const existing = legByPair.get(`${stop.id}:${next.id}`);
    return {
      id: existing?.id ?? `route-leg-${stop.id}-${next.id}`,
      fromStopId: stop.id,
      toStopId: next.id,
      mode: existing?.mode ?? currentLegs[Math.min(index, Math.max(0, currentLegs.length - 1))]?.mode ?? "drive",
      duration: existing?.duration ?? "—",
      distance: existing?.distance ?? "—",
      via: existing?.via,
      bookedBookingId: existing?.bookedBookingId,
    };
  });
}

function legModeIcon(mode: RouteLegMode) {
  switch (mode) {
    case "bus":
    case "transit":
      return Bus;
    case "train":
      return Train;
    case "flight":
      return Plane;
    case "walk":
      return Footprints;
    default:
      return Car;
  }
}

function legModeLabel(mode: RouteLegMode, t: TFunction) {
  switch (mode) {
    case "bus":
      return t("tripWorkspace.route.bus");
    case "transit":
      return t("tripWorkspace.route.transit");
    case "train":
      return t("tripWorkspace.route.train");
    case "flight":
      return t("tripWorkspace.route.flight");
    case "walk":
      return t("tripWorkspace.route.walk");
    default:
      return t("tripWorkspace.route.drive");
  }
}

function tagIcon(id: string) {
  if (id === "tickets") return Banknote;
  if (id === "accommodation") return BedDouble;
  if (id === "lunch" || id === "dinner" || id === "requires-user-choice") return Utensils;
  return null;
}

function formatDayTime(
  day: number,
  time: string,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  return t("tripWorkspace.route.dayTime", {
    defaultValue: "День {{day}} • {{time}}",
    day,
    time,
  });
}

const MAP_PROVIDER_OPTIONS: Array<{
  provider: ExternalMapProvider;
  labelKey: string;
}> = [
  { provider: "yandex", labelKey: "tripWorkspace.route.yandexMaps" },
];

function formatStopCostRange(stop: RouteStop): string {
  if (!stop.cost) return "—";
  const { minAmount, maxAmount, amount, currency } = stop.cost;
  return minAmount != null && maxAmount != null
    ? `${minAmount}–${maxAmount} ${currency}`
    : `${amount} ${currency}`;
}

function isWalkingDistanceLeg(leg: Pick<RouteLeg, "duration" | "distance">): boolean {
  const duration = leg.duration.trim().toLowerCase();
  const distance = leg.distance.trim().toLowerCase();
  return /^(?:≈\s*)?0(?:[.,]0+)?\s*(?:мин|min|хв|分钟)\b/iu.test(duration) ||
    /^0(?:[.,]0+)?\s*(?:м|m|метр|米)\b/iu.test(distance);
}

function cleanRouteStopName(stop: RouteStop, t: TFunction): RouteStop {
  const cleanName = catalogCleanName(stop.name, stop.id);
  if (!stop.requiresUserChoice || stop.source !== "external-search") {
    return { ...stop, name: cleanName };
  }

  const persistedArea = cleanName.match(/\bnear\s+(.+)$/i)?.[1]?.trim();
  const area = stop.city?.trim() || stop.region?.trim() || persistedArea || t("tripWorkspace.route.servicePlaceholders.routeArea");
  const isAccommodation = stop.type === "accommodation";
  const isLunch = stop.tags.some((tag) => tag.id === "lunch");
  const nameKey = isAccommodation
    ? "tripWorkspace.route.servicePlaceholders.accommodationName"
    : isLunch
      ? "tripWorkspace.route.servicePlaceholders.lunchName"
      : "tripWorkspace.route.servicePlaceholders.dinnerName";
  const descriptionKey = isAccommodation
    ? "tripWorkspace.route.servicePlaceholders.accommodationDescription"
    : "tripWorkspace.route.servicePlaceholders.mealDescription";

  return {
    ...stop,
    name: t(nameKey, { area }),
    description: t(descriptionKey, { area, range: formatStopCostRange(stop) }),
  };
}

function cleanRouteStops(stops: RouteStop[], t: TFunction): RouteStop[] {
  return stops.map((stop) => cleanRouteStopName(stop, t));
}

function parseClockMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function stopChronologyValue(stop: RouteStop, timeOverride?: string): number | null {
  const minutes = parseClockMinutes(timeOverride ?? stop.time);
  if (minutes == null) return null;
  return stop.day * 24 * 60 + minutes;
}

interface ExternalMapsMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (provider: ExternalMapProvider) => void;
  t: TFunction;
  label?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  icon?: "external" | "map";
}

function ExternalMapsMenu({
  isOpen,
  onToggle,
  onClose,
  onSelect,
  t,
  label,
  ariaLabel,
  className,
  triggerClassName,
  icon = "external",
}: ExternalMapsMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const TriggerIcon = icon === "map" ? MapIcon : ExternalLink;
  const resolvedLabel = label ?? t("tripWorkspace.route.openInMaps");
  const resolvedAriaLabel = ariaLabel ?? resolvedLabel;

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen, onClose]);

  return (
    <div className={cn(styles.mapsMenuWrap, className)} ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={cn(styles.mapsMenuTrigger, triggerClassName)}
        aria-label={resolvedAriaLabel}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={onToggle}
      >
        <TriggerIcon size={icon === "map" ? 15 : 12} aria-hidden />
        <span>{resolvedLabel}</span>
        <ChevronDown size={12} className={cn(styles.mapsMenuChevron, isOpen && styles.mapsMenuChevronOpen)} aria-hidden />
      </button>
      {isOpen && (
        <div className={styles.mapsMenuDropdown} role="menu">
          {MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
            <button
              key={provider}
              type="button"
              role="menuitem"
              className={styles.mapsMenuItem}
              onClick={() => onSelect(provider)}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TripRouteView({ tripId }: TripRouteViewProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { user, isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const { data: apiRoute, isLoading, hasLoaded, refetch } = useTripRoute(tripId);
  const {
    data: tripLocations,
    isLoading: locationsLoading,
    hasLoaded: locationsLoaded,
    error: locationsError,
    refetch: refetchLocations,
  } = useTripLocations(isGuest ? "" : tripId);
  useEffect(() => {
    const onRouteUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId?: string }>).detail;
      if (detail?.tripId === tripId) {
        void refetch();
        void refetchLocations();
      }
    };
    window.addEventListener("trip-route-updated", onRouteUpdated);
    window.addEventListener("trip-calendar-updated", onRouteUpdated);
    return () => {
      window.removeEventListener("trip-route-updated", onRouteUpdated);
      window.removeEventListener("trip-calendar-updated", onRouteUpdated);
    };
  }, [refetch, refetchLocations, tripId]);

  // Targeted typed-bus subscriptions — refetch only what changed.
  useEffect(() => {
    return onTripSyncMany({
      "location:added": (event) => {
        if (event.tripId !== tripId) return;
        void refetch();
        void refetchLocations();
      },
      "location:removed": (event) => {
        if (event.tripId !== tripId) return;
        void refetch();
        void refetchLocations();
      },
    });
  }, [refetch, refetchLocations, tripId]);

  const [stops, setStops] = useState<RouteStop[]>([]);
  const [legs, setLegs] = useState<RouteLeg[]>([]);
  const [displayLegs, setDisplayLegs] = useState<RouteLeg[]>([]);
  const [originLegSegments, setOriginLegSegments] = useState<OriginLegSegment[]>([]);
  const materializedOnboardingRouteRef = useRef(false);

  const routeEnhancementOptions = useMemo(() => {
    const creation = trip?.creationState;
    const creationTravelers =
      1 + (creation?.selectedFriends?.length ?? 0) + (creation?.emailInvites?.length ?? 0);
    const memberTravelers = 1 + (trip?.members?.length ?? 0);
    return {
      travelerCount: Math.max(1, creationTravelers, memberTravelers),
      budgetAmount: creation?.budgetAmount ?? trip?.totalBudget ?? 0,
      budgetCurrency: creation?.budgetCurrency ?? trip?.currency ?? "BYN",
      budgetAllocation: creation?.budgetAllocation,
      locale: i18n.language,
      preferredTransport: creation?.transport?.preferredTransport,
      startDate:
        trip?.startDate ??
        creation?.travelDates?.departureDate ??
        creation?.travelDates?.startDate ??
        undefined,
      endDate:
        trip?.endDate ??
        creation?.travelDates?.returnDate ??
        creation?.travelDates?.endDate ??
        undefined,
    };
  }, [i18n.language, trip]);

  // Materialize onboarding route ONLY when API has truly finished loading and returned empty stops.
  // This prevents a race where the API call is still in-flight and we unnecessarily rebuild.
  useEffect(() => {
    if (isGuest || materializedOnboardingRouteRef.current || !tripId || !trip || !hasLoaded) return;
    if (((apiRoute?.stops as RouteStop[] | undefined) ?? []).length > 0) return;

    const rawStops = trip.creationState?.routePlanning?.selectedRouteStops ?? [];
    if (rawStops.length === 0) return;

    materializedOnboardingRouteRef.current = true;
    void materializeOnboardingRoute(tripId, rawStops, {
      tripDays: tripDurationDaysFromTrip(trip),
      locale: i18n.language,
      ...(trip.creationState?.routePlanning?.selectedServiceStops
        ? { selectedServiceStops: trip.creationState.routePlanning.selectedServiceStops }
        : {}),
      ...routeEnhancementOptions,
    })
      .then((result) => {
        if (!result?.routePoints.length) {
          materializedOnboardingRouteRef.current = false;
          return;
        }
        useTripsStore.getState().setRoutePoints(tripId, result.routePoints);
        void refetch();
        void refetchLocations();
      })
      .catch((error) => {
        materializedOnboardingRouteRef.current = false;
        console.warn("[trip-route] onboarding route materialize failed", error);
      });
  }, [apiRoute?.stops, hasLoaded, i18n.language, isGuest, refetch, refetchLocations, routeEnhancementOptions, trip, tripId]);

  // ── Set stops/legs from persisted server data (trusted source of truth) ──
  // Server recalculates the route when locations are added/removed via
  // rebuildRouteFromLocationSelectionsInTx, so we never need to rebuild client-side.
  // Only legacy fallback for very old trips that used route.points format.
  useEffect(() => {
    if (isGuest) return;
    const apiStops = (apiRoute?.stops as RouteStop[] | undefined) ?? [];
    const apiLegs = (apiRoute?.legs as RouteLeg[] | undefined) ?? [];

    // Trust persisted server data — it's the source of truth.
    // Server recalculates the route when locations change.
    if (apiStops.length > 0) {
      setStops(cleanRouteStops(apiStops, t));
      setLegs(apiLegs);
      setActiveStopId((current) => current ?? apiStops[0]?.id ?? null);
      setStopTimes(Object.fromEntries(apiStops.map((s) => [s.id, s.time])));
      return;
    }

    // Still loading initial data — wait for API to return
    if (!hasLoaded) return;

    // Legacy fallback for very old trips that used route.points format
    const legacyRoutePoints = trip?.route?.points ?? [];
    if (legacyRoutePoints.length > 0) {
      const plan = buildRoutePlanFromPlaces(
        legacyRoutePoints.map((point, index) => ({
          id: `route-point-${index}-${point.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "-")}`,
          name: point.name,
          description: point.description ?? "",
          coordinates: point.coordinates,
        })),
        tripDurationDaysFromTrip(trip),
        routeEnhancementOptions
      );
      setStops(cleanRouteStops(plan.stops, t));
      setLegs(plan.legs);
      setActiveStopId((current) => current ?? plan.stops[0]?.id ?? null);
      setStopTimes(Object.fromEntries(plan.stops.map((s) => [s.id, s.time])));
      return;
    }

    // Empty state — onboarding materialize effect will handle if there are onboarding stops
    setStops([]);
    setLegs([]);
    setActiveStopId(null);
    setStopTimes({});
  }, [apiRoute, hasLoaded, i18n.language, isGuest, routeEnhancementOptions, t, trip]);

  useEffect(() => {
    if (stops.length === 0 || legs.length === 0) {
      setDisplayLegs(legs);
      return;
    }

    let cancelled = false;
    void enrichRouteLegsWithRouting(stops, legs, i18n.language).then((enriched) => {
      if (!cancelled) setDisplayLegs(enriched);
    });

    return () => {
      cancelled = true;
    };
  }, [stops, legs, i18n.language]);

  const departure = trip?.creationState?.departureLocation;
  const originStop = useMemo(() => {
    if (!departure?.label?.trim()) return null;
    return buildOriginStop(
      departure,
      t("tripWorkspace.route.myLocation")
    );
  }, [departure, t]);

  useEffect(() => {
    if (!originStop || stops.length === 0) {
      setOriginLegSegments([]);
      return;
    }

    let cancelled = false;
    const transport = trip?.creationState?.transport;

    void buildOriginLegSegments(originStop, stops[0]!, i18n.language, {
      preferredTransport: transport?.preferredTransport,
    }).then((segments) => {
      if (!cancelled) setOriginLegSegments(segments);
    });

    return () => {
      cancelled = true;
    };
  }, [originStop, stops, trip?.creationState?.transport, i18n.language]);

  const [legPickerIndex, setLegPickerIndex] = useState<number | null>(null);
  const [updatingLegMode, setUpdatingLegMode] = useState(false);
  const [activeStopId, setActiveStopId] = useState<string | null>(null);
  const [mapsMenuStopId, setMapsMenuStopId] = useState<string | null>(null);
  const [routeMapsMenuOpen, setRouteMapsMenuOpen] = useState(false);
  const [stopTimes, setStopTimes] = useState<Record<string, string>>({});
  const [failedStopImageIds, setFailedStopImageIds] = useState<Set<string>>(() => new Set());
  const [alesyaDismissed, setAlesyaDismissed] = useState(false);
  const [mobileView, setMobileView] = useState<"map" | "list">("list");
  const [menuStop, setMenuStop] = useState<RouteStop | null>(null);
  const [detailStop, setDetailStop] = useState<RouteStop | null>(null);
  const [editTimeStop, setEditTimeStop] = useState<RouteStop | null>(null);
  const [draftTime, setDraftTime] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const isMobile = useIsMobile();

  const mapPanelRef = useRef<HTMLElement>(null);

  const href = useCallback(
    (section: string, query?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${query ? `?${query}` : ""}`, locale),
    [locale, tripId]
  );

  const participants = useMemo(
    () => [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you"), avatar: user?.avatar },
      ...(trip?.members ?? []).filter((m) => m.id !== user?.id),
    ],
    [trip?.members, user?.avatar, user?.id, user?.name, t]
  );

  const handleAddStop = () => {
    router.push(href("locations"));
  };

  const handleOpenGroup = () => {
    router.push(href("group"));
  };

  const buildCurrentExportPlan = async (): Promise<TripRoutePlanExport> => {
    const dateRange =
      trip?.startDate && trip?.endDate
        ? `${formatDisplayDate(trip.startDate, i18n.language)} – ${formatDisplayDate(trip.endDate, i18n.language)}`
        : undefined;
    const budget = await api.get<{
      currency?: string;
      total_spent?: number;
      participant_totals?: Array<{ userId: string; name: string; amount: number; categories?: Array<{ categoryId: string; amount: number }> }>;
    }>(`/trips/${tripId}/budget`, { retry: true, timeoutMs: 25000 });

    return {
      tripName: trip?.name ?? t("tripWorkspace.currentTrip"),
      dateRange,
      stops: stops.map((stop) => ({
        day: stop.day,
        time: stopTimes[stop.id] ?? stop.time,
        name: stop.name,
        description: stop.description,
        tags: stop.tags.map((tag) => t(tag.labelKey)),
      })),
      legs: displayLegs,
      currency: budget.currency ?? trip?.currency ?? "BYN",
      totalSpent: budget.total_spent,
      participantTotals: budget.participant_totals,
    };
  };

  const handleExportPdf = async () => {
    if (exportingPdf || stops.length === 0) return;
    setExportingPdf(true);
    try {
      const plan = await buildCurrentExportPlan();
      await exportTripRoutePlanToPDF(plan, mapPanelRef.current, i18n.language);
    } catch {
      showToast.error(t("tripWorkspace.route.exportPdfError"));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (exportingExcel || stops.length === 0) return;
    setExportingExcel(true);
    try {
      const plan = await buildCurrentExportPlan();
      await exportTripRoutePlanToExcel(plan, i18n.language, mapPanelRef.current);
    } catch {
      showToast.error(t("pdf.fileCreateError"));
    } finally {
      setExportingExcel(false);
    }
  };

  const routeMapStops = useMemo(
    () => (originStop ? [originStop, ...stops] : stops),
    [originStop, stops]
  );
  const allMapExportStops = useMemo(
    () => routeMapStops.filter((stop) => stop.type !== "free-day"),
    [routeMapStops]
  );

  const openStopInExternalMap = useCallback((stop: RouteStop, provider: ExternalMapProvider) => {
    const url = buildExternalMapPlaceUrl(provider, stop.coordinates);
    window.open(url, "_blank", "noopener,noreferrer");
    setMapsMenuStopId(null);
  }, []);

  const handleMapStopSelect = useCallback((stopId: string) => {
    setActiveStopId(stopId);
    const stop = routeMapStops.find((item) => item.id === stopId);
    if (stop) setDetailStop(stop);
  }, [routeMapStops]);

  const openRouteInExternalMap = useCallback(
    (provider: ExternalMapProvider) => {
      const url = buildExternalMapRouteUrl(provider, allMapExportStops);
      if (!url) {
        showToast.error(
          t("tripWorkspace.route.openRouteError")
        );
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
      setRouteMapsMenuOpen(false);
    },
    [allMapExportStops, t]
  );

  const alesyaHint = useMemo(() => {
    if (stops.length >= 2 && displayLegs.length > 0) {
      const from = stops[0]?.name ?? "";
      const to = stops[1]?.name ?? "";
      const leg = displayLegs[0];
      const duration = leg?.duration ?? "";
      if (from && to && duration && duration !== "…") {
        return t(
          "tripWorkspace.route.alesyaHintDynamic", { from, to, duration }
        );
      }
    }
    return t(
      "tripWorkspace.route.alesyaHintGeneric"
    );
  }, [displayLegs, stops, t]);

  const handleTagClick = (tagId: string, stop: RouteStop) => {
    const actionUrl = stop.actionUrl ?? stop.action_url;
    const openActionUrl = () => {
      if (!actionUrl) return false;
      window.open(actionUrl, "_blank", "noopener,noreferrer");
      return true;
    };

    switch (tagId) {
      case "tickets":
        if (!openActionUrl()) router.push(href("locations"));
        break;
      case "accommodation":
      case "requires-user-choice":
        if (openActionUrl()) break;
        router.push(href("locations"));
        break;
      case "lunch":
        if (openActionUrl()) break;
        router.push(href("locations", "category=food"));
        break;
      case "dinner":
        if (openActionUrl()) break;
        router.push(href("locations", "category=food"));
        break;
      case "walk":
        setActiveStopId(stop.id);
        showToast.info(t("tripWorkspace.route.walkHint"));
        break;
      default:
        break;
    }
  };

  const handleLegClick = (index: number) => {
    setLegPickerIndex(index);
  };

  const applyLegSelection = async (mode: RouteLegMode) => {
    if (legPickerIndex == null || legPickerIndex < 0 || updatingLegMode) return;
    const index = legPickerIndex;
    const sourceLeg = legs[index];
    const fromStop = stops[index];
    const toStop = stops[index + 1];
    if (!sourceLeg || !fromStop || !toStop) return;

    setUpdatingLegMode(true);
    try {
      const metrics = await computeLegMetrics(
        { lat: fromStop.coordinates[0], lon: fromStop.coordinates[1] },
        { lat: toStop.coordinates[0], lon: toStop.coordinates[1] },
        mode,
        i18n.language
      );
      const nextLegs = legs.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              mode,
              duration: metrics?.duration ?? item.duration,
              distance: metrics?.distance ?? item.distance,
              via: undefined,
              segments: undefined,
            }
          : item
      );

      setLegs(nextLegs);
      setDisplayLegs(nextLegs);
      setLegPickerIndex(null);

      if (!isGuest) {
        await ensureTripOnServer(tripId);
        await saveTripRoute(tripId, { stops, legs: nextLegs });
        dispatchItineraryUpdated(tripId);
        await refetch();
      }
      showToast.success(t("tripWorkspace.route.transportUpdated"));
    } catch {
      setLegs(legs);
      setDisplayLegs(displayLegs);
      showToast.error(t("tripWorkspace.route.transportUpdateError"));
    } finally {
      setUpdatingLegMode(false);
    }
  };

  const handleFindLunch = () => {
    setAlesyaDismissed(true);
    const url = buildYandexMapsRouteSearchUrl(
      routeMapStops,
      t("tripWorkspace.route.findLunchQuery"),
      "auto"
    );
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      router.push(href("locations", "category=food"));
    }
    showToast.success(t("tripWorkspace.route.findLunchDone"));
  };

  const openEditTime = (stop: RouteStop) => {
    setMenuStop(null);
    setEditTimeStop(stop);
    setDraftTime(stopTimes[stop.id] ?? stop.time);
  };

  const saveStopTime = async () => {
    if (!editTimeStop || !draftTime.trim()) return;
    const normalized = draftTime.trim();
    const nextTimeValue = stopChronologyValue(editTimeStop, normalized);
    if (nextTimeValue == null) {
      showToast.error(t("tripWorkspace.route.invalidTime"));
      return;
    }

    const stopIndex = stops.findIndex((stop) => stop.id === editTimeStop.id);
    const previous = stopIndex > 0 ? stops[stopIndex - 1] : null;
    const next = stopIndex >= 0 ? stops[stopIndex + 1] : null;
    const previousValue = previous ? stopChronologyValue(previous, stopTimes[previous.id] ?? previous.time) : null;
    const nextValue = next ? stopChronologyValue(next, stopTimes[next.id] ?? next.time) : null;

    if (previousValue != null && nextTimeValue <= previousValue) {
      showToast.error(t("tripWorkspace.route.timeBeforePrevious"));
      return;
    }
    if (nextValue != null && nextTimeValue >= nextValue) {
      showToast.error(t("tripWorkspace.route.timeAfterNext"));
      return;
    }

    const previousStops = stops;
    const previousTime = stopTimes[editTimeStop.id] ?? editTimeStop.time;
    const nextStops = stops.map((stop) =>
      stop.id === editTimeStop.id ? { ...stop, time: normalized } : stop
    );
    setStops(nextStops);
    setStopTimes((prev) => ({ ...prev, [editTimeStop.id]: normalized }));
    setEditTimeStop(null);

    if (isGuest) {
      showToast.success(t("tripWorkspace.route.timeSaved"));
      return;
    }

    try {
      await ensureTripOnServer(tripId);
      await saveTripRoute(tripId, { stops: nextStops, legs });
      dispatchItineraryUpdated(tripId);
      void refetch();
      showToast.success(t("tripWorkspace.route.timeSaved"));
    } catch {
      setStops(previousStops);
      setStopTimes((prev) => ({ ...prev, [editTimeStop.id]: previousTime }));
      showToast.error(t("tripWorkspace.route.timeSaveError"));
    }
  };

  const removeStopFromRoute = async (stop: RouteStop) => {
    setMenuStop(null);

    if (stop.type === "free-day" || stop.id === ORIGIN_STOP_ID) {
      showToast.error(t("tripWorkspace.route.removeGeneratedStopError"));
      return;
    }

    const catalog = ((tripLocations?.selected ?? []) as Array<{
      id: string;
      name: string;
      coordinates: [number, number];
    }>);
    const selected = ((tripLocations?.selected ?? []) as Array<{ id: string }>).map((s) => s.id);
    const explicitPlaceId = stop.placeId?.trim();
    const catalogId =
      stop.type === "attraction"
        ? ((explicitPlaceId && selected.includes(explicitPlaceId) ? explicitPlaceId : null) ??
          selected.find((id) =>
            catalog.some((c) => c.id === id && catalogCleanName(c.name, c.id) === catalogCleanName(stop.name, stop.id))
          ) ??
          null)
        : null;

    if (catalogId) {
      const nextIds = selected.filter((id) => id !== catalogId);
      try {
        if (isGuest) {
          const nextStops = stops.filter((item) => item.id !== stop.id);
          setStops(nextStops);
          setLegs(rebuildLegsForStops(nextStops, legs));
        } else {
          await ensureTripOnServer(tripId);
          await saveLocationSelections(tripId, nextIds);
          dispatchItineraryUpdated(tripId);
          await refetch();
          await refetchLocations();
        }
        showToast.info(t("tripWorkspace.route.stopRemoved", { name: stop.name }));
      } catch {
        showToast.error(t("tripWorkspace.route.removeStopError"));
      }
      return;
    }

    if (stop.type === "attraction") {
      showToast.error(t("tripWorkspace.route.removeStopError"));
      return;
    }

    // Service/custom rows are route-level choices. Removing them must not mutate
    // the canonical catalog selection set; persist the remaining route directly.
    const nextStops = stops.filter((item) => item.id !== stop.id);
    const rebuiltLegs = rebuildLegsForStops(nextStops, legs);

    try {
      const nextLegs = await enrichRouteLegsWithRouting(nextStops, rebuiltLegs, i18n.language).catch(() => rebuiltLegs);
      setStops(nextStops);
      setLegs(nextLegs);
      setDisplayLegs(nextLegs);
      if (!isGuest) {
        await ensureTripOnServer(tripId);
        await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
        dispatchItineraryUpdated(tripId);
        await refetch();
      }
      showToast.info(t("tripWorkspace.route.stopRemoved", { name: stop.name }));
    } catch {
      await refetch();
      showToast.error(t("tripWorkspace.route.removeStopError"));
    }
  };

  const apiStopsCount = (apiRoute?.stops as RouteStop[] | undefined)?.length ?? 0;
  const selectedLocationsCount = ((tripLocations?.selected ?? []) as unknown[]).length;
  const waitingForLocationsFallback =
    !isGuest &&
    hasLoaded &&
    apiStopsCount === 0 &&
    selectedLocationsCount === 0 &&
    locationsLoading &&
    !locationsLoaded &&
    !locationsError;

  if (!isGuest && ((isLoading && !hasLoaded) || waitingForLocationsFallback)) {
    return <TripRouteSkeleton />;
  }

  const renderLegBlock = (leg: RouteLeg | OriginLegSegment, index: number, interactive = true) => {
    const LegIcon = legModeIcon(leg.mode);
    const walkingDistance = isWalkingDistanceLeg(leg);
    const content = (
      <>
        <span className={styles.legIcon} aria-hidden>
          <LegIcon size={15} />
        </span>
        <span className={styles.legMain}>
          <span className={styles.legTitle}>{legModeLabel(leg.mode, t)}</span>
          <span className={styles.legMeta}>
            {walkingDistance ? t("tripWorkspace.route.walkingDistance") : leg.duration}
            {!walkingDistance && leg.distance && leg.distance !== "—" ? ` · ${leg.distance}` : ""}
            {leg.via ? ` · ${t("tripWorkspace.route.via")} ${leg.via}` : ""}
          </span>
        </span>
      </>
    );

    if (!interactive) {
      return (
        <div className={styles.leg} data-mode={leg.mode}>
          {content}
        </div>
      );
    }

    return (
      <button
        type="button"
        className={styles.leg}
        data-mode={leg.mode}
        onClick={() => handleLegClick(index)}
      >
        {content}
      </button>
    );
  };

  const renderOriginCard = (stop: RouteStop) => (
    <article className={cn(styles.stopCard, styles.originCard)}>
      <div className={styles.originIconWrap} aria-hidden>
        <MapPin size={18} />
      </div>
      <div className={styles.stopCardBody}>
        <span className={styles.originEyebrow}>
          {t("tripWorkspace.route.fromMyLocation")}
        </span>
        <h3 className={styles.stopName}>{stop.name}</h3>
        <p className={styles.stopDescription}>{stop.description}</p>
      </div>
    </article>
  );

  const renderStopCard = (stop: RouteStop, index: number) => {
    if (stop.id === ORIGIN_STOP_ID) {
      return renderOriginCard(stop);
    }

    const isActive = stop.id === activeStopId;
    const displayTime = stopTimes[stop.id] ?? stop.time;
    const displayName = stop.type === "free-day"
      ? t("tripWorkspace.route.freeDayTitle")
      : stop.name;
    const displayDescription = stop.type === "free-day"
      ? t("tripWorkspace.route.freeDayDescription")
      : stop.description;
    const isServiceStop = stop.type === "accommodation" || stop.type === "restaurant";
    const rawPhotoSrc = isServiceStop ? "" : stop.image;
    const photoSrc = failedStopImageIds.has(stop.id) ? "" : rawPhotoSrc;
    const stopNumber = String(index).padStart(2, "0");
    const stopMarker = stop.type === "accommodation" ? "H" : stopNumber;
    return (
      <article
        key={stop.id}
        className={cn(
          styles.stopCard,
          stop.type === "accommodation" && styles.stopCardAccommodation,
          stop.type === "restaurant" && styles.stopCardRestaurant,
          isActive && styles.stopCardActive
        )}
        onClick={() => setActiveStopId(stop.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setActiveStopId(stop.id);
          }
        }}
        tabIndex={0}
        role="button"
        aria-pressed={isActive}
      >
        {photoSrc ? (
          <div className={styles.stopImageWrap}>
            <SafeImage
              src={photoSrc}
              alt={displayName}
              fill
              className={styles.stopImage}
              loading="eager"
              onError={() =>
                setFailedStopImageIds((prev) => {
                  if (prev.has(stop.id)) return prev;
                  return new Set(prev).add(stop.id);
                })
              }
            />
            <div className={styles.stopImageOverlay}>
              {stop.type !== "free-day" && (
                <ExternalMapsMenu
                  isOpen={mapsMenuStopId === stop.id}
                  onToggle={() =>
                    setMapsMenuStopId((current) => (current === stop.id ? null : stop.id))
                  }
                  onClose={() => setMapsMenuStopId(null)}
                  onSelect={(provider) => openStopInExternalMap(stop, provider)}
                  t={t}
                />
              )}
              <span className={styles.stopIndex}>{stopMarker}</span>
            </div>
          </div>
        ) : null}

        <div className={styles.stopCardBody}>
          <div className={styles.stopCardTop}>
            <span className={styles.stopMeta}>{formatDayTime(stop.day, displayTime, t)}</span>
            <div className={styles.stopTopActions}>
              {!photoSrc && (
                <>
                  {stop.type !== "free-day" && (
                    <ExternalMapsMenu
                      isOpen={mapsMenuStopId === stop.id}
                      onToggle={() =>
                        setMapsMenuStopId((current) => (current === stop.id ? null : stop.id))
                      }
                      onClose={() => setMapsMenuStopId(null)}
                      onSelect={(provider) => openStopInExternalMap(stop, provider)}
                      t={t}
                    />
                  )}
                  <span className={styles.stopIndex}>{stopMarker}</span>
                </>
              )}
              {stop.type !== "free-day" && (
                <button
                  type="button"
                  className={styles.menuBtn}
                  aria-label={t("common.more")}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuStop(stop);
                  }}
                >
                  <MoreHorizontal size={16} />
                </button>
              )}
            </div>
          </div>

          <h3 className={styles.stopName}>{displayName}</h3>
          <p className={styles.stopDescription}>{displayDescription}</p>

          {stop.tags.length > 0 && (
            <div className={styles.tags}>
              {stop.tags.map((tag) => {
                const Icon = tagIcon(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    className={styles.tagBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTagClick(tag.id, stop);
                    }}
                  >
                    <Badge tone={tag.tone ?? "neutral"} size="sm">
                      {Icon && <Icon size={12} aria-hidden />}
                      {t(tag.labelKey)}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerMain}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{t("tripWorkspace.route.title")}</h1>
            <Badge tone="brand" size="sm">
              {t("tripWorkspace.route.stopsCount", { count: stops.length })}
            </Badge>
          </div>
          <p className={styles.subtitle}>
            {trip?.name ?? t("tripWorkspace.currentTrip")}
            {" · "}
            {t("tripWorkspace.route.sharedWithGroup")}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.participantsBtn} onClick={handleOpenGroup} aria-label={t("tripWorkspace.route.openGroup")}>
            <AvatarGroup max={4}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="sm" />
              ))}
            </AvatarGroup>
          </button>
          {stops.length > 0 && allMapExportStops.length >= 2 && (
            <ExternalMapsMenu
              isOpen={routeMapsMenuOpen}
              onToggle={() => {
                setRouteMapsMenuOpen((open) => !open);
                setMapsMenuStopId(null);
              }}
              onClose={() => setRouteMapsMenuOpen(false)}
              onSelect={openRouteInExternalMap}
              t={t}
              className={styles.headerMapsMenu}
              triggerClassName={styles.headerMapsTrigger}
              icon="map"
              label={t("tripWorkspace.route.openRouteInMaps")}
              ariaLabel={t(
                "tripWorkspace.route.openRouteInMapsAria"
              )}
            />
          )}
          {stops.length > 0 && (
            <>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Download size={15} />}
                disabled={exportingPdf}
                onClick={() => void handleExportPdf()}
              >
                {exportingPdf ? t("common.loading") : t("tripWorkspace.route.exportPdf")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<FileSpreadsheet size={15} />}
                disabled={exportingExcel}
                onClick={() => void handleExportExcel()}
              >
                {exportingExcel ? t("common.loading") : t("tripWorkspace.settings.exportExcelAction")}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus size={15} />}
            data-alesya-target="route-add-stop"
            onClick={handleAddStop}
          >
            {t("tripWorkspace.route.addStop")}
          </Button>
        </div>
      </header>

      {isMobile && (
        <div className={styles.viewSwitch} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "list"}
            className={cn(styles.viewSwitchBtn, mobileView === "list" && styles.viewSwitchBtnActive)}
            onClick={() => setMobileView("list")}
          >
            <List size={16} />
            <span>{t("tripWorkspace.route.viewList")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "map"}
            className={cn(styles.viewSwitchBtn, mobileView === "map" && styles.viewSwitchBtnActive)}
            onClick={() => setMobileView("map")}
          >
            <MapIcon size={16} />
            <span>{t("tripWorkspace.route.viewMap")}</span>
          </button>
        </div>
      )}

      <div className={styles.body}>
        <section
          className={cn(styles.timeline, isMobile && mobileView === "map" && styles.hiddenMobile)}
          data-alesya-target="route-timeline"
          aria-label={t("tripWorkspace.route.timeline")}
        >
          <div className={styles.timelineInner}>
            {stops.length === 0 && (
              <div className={styles.emptyRouteState}>
                <div className={styles.emptyRouteIcon} aria-hidden><MapPin size={22} /></div>
                <div className={styles.emptyRouteCopy}>
                  <strong>{t("tripWorkspace.route.emptyTitle", { defaultValue: "Маршрут пока пуст" })}</strong>
                  <span>{t("tripWorkspace.route.emptyText", { defaultValue: "Добавьте первую остановку — карта и расписание обновятся автоматически." })}</span>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Plus size={15} />}
                  onClick={handleAddStop}
                >
                  {t("tripWorkspace.route.addFirstStop")}
                </Button>
              </div>
            )}
            {originStop && stops.length > 0 && (
              <div key={originStop.id} className={styles.timelineItem}>
                <div className={styles.timelineRail} aria-hidden>
                  <span className={cn(styles.timelineDot, styles.timelineDotOrigin)} />
                  {(stops.length > 0 || originLegSegments.length > 0) && (
                    <span className={styles.timelineLine} />
                  )}
                </div>
                <div className={styles.timelineContent}>
                  {renderStopCard(originStop, 0)}
                  {originLegSegments.map((segment, segmentIndex) => (
                    <div key={`origin-leg-${segmentIndex}`}>
                      {renderLegBlock(segment, -1, false)}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {stops.map((stop, index) => (
              <div key={stop.id} className={styles.timelineItem}>
                <div className={styles.timelineRail} aria-hidden>
                  <span
                    className={cn(
                      styles.timelineDot,
                      stop.type === "accommodation" && styles.timelineDotAccommodation,
                      stop.type === "restaurant" && styles.timelineDotRestaurant,
                      stop.id === activeStopId && styles.timelineDotActive
                    )}
                  />
                  {index < stops.length - 1 && <span className={styles.timelineLine} />}
                </div>

                <div className={styles.timelineContent}>
                  {renderStopCard(stop, originStop ? index + 1 : index + 1)}
                  {displayLegs[index] && renderLegBlock(displayLegs[index]!, index)}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          ref={mapPanelRef}
          className={cn(styles.mapPanel, isMobile && mobileView === "list" && styles.hiddenMobile)}
          data-alesya-target="route-map"
          aria-label={t("tripWorkspace.route.map")}
        >
          {(!isMobile || mobileView === "map") && (
            <TripRouteMap
              stops={originStop ? [originStop, ...stops] : stops}
              legs={
                originStop && stops[0] && originLegSegments[0]
                  ? [
                      {
                        id: `leg-${ORIGIN_STOP_ID}-${stops[0].id}`,
                        fromStopId: ORIGIN_STOP_ID,
                        toStopId: stops[0].id,
                        mode: originLegSegments[0].mode,
                        duration: originLegSegments[0].duration,
                        distance: originLegSegments[0].distance,
                      },
                      ...displayLegs,
                    ]
                  : displayLegs
              }
              activeStopId={activeStopId}
              onStopSelect={handleMapStopSelect}
            />
          )}

          {!alesyaDismissed && (
            <div
              className={styles.alesyaBubble}
              data-export-ignore
              role="button"
              tabIndex={0}
              onClick={handleFindLunch}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                handleFindLunch();
              }}
            >
              <button
                type="button"
                className={styles.alesyaClose}
                aria-label={t("common.close")}
                onClick={(event) => {
                  event.stopPropagation();
                  setAlesyaDismissed(true);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  event.stopPropagation();
                  setAlesyaDismissed(true);
                }}
              >
                <X size={13} />
              </button>
              <div className={styles.alesyaAvatar}>
                <Sparkles size={14} />
              </div>
              <div className={styles.alesyaContent}>
                <p>{alesyaHint}</p>
                <span className={styles.alesyaAction}>
                  {t("tripWorkspace.route.findLunch")}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      <Modal
        open={!!menuStop}
        onClose={() => setMenuStop(null)}
        title={menuStop?.name}
        size="sm"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setMenuStop(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        }
      >
        {menuStop && (
          <ul className={styles.menuList}>
            {menuStop.type !== "free-day" && (
              <li>
                <button type="button" onClick={() => openEditTime(menuStop)}>
                  <Clock3 size={18} />
                  {t("tripWorkspace.route.editTime")}
                </button>
              </li>
            )}
            {menuStop.type !== "free-day" && MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
              <li key={provider}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStopId(menuStop.id);
                    openStopInExternalMap(menuStop, provider);
                    setMenuStop(null);
                  }}
                >
                  <ExternalLink size={18} />
                  {t(labelKey)}
                </button>
              </li>
            ))}
            {menuStop.type !== "free-day" && menuStop.id !== ORIGIN_STOP_ID && (
              <li>
                <button type="button" className={styles.menuDanger} onClick={() => removeStopFromRoute(menuStop)}>
                  <Trash2 size={18} />
                  {t("tripWorkspace.route.removeStop")}
                </button>
              </li>
            )}
          </ul>
        )}
      </Modal>

      <Modal
        open={!!detailStop}
        onClose={() => setDetailStop(null)}
        title={detailStop?.name}
        subtitle={
          detailStop
            ? formatDayTime(detailStop.day, stopTimes[detailStop.id] ?? detailStop.time, t)
            : undefined
        }
        size="md"
        footer={
          detailStop && detailStop.type !== "free-day" ? (
            <div className={styles.modalFooter}>
              {MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
                <Button
                  key={provider}
                  variant="outline"
                  leftIcon={<ExternalLink size={14} />}
                  onClick={() => openStopInExternalMap(detailStop, provider)}
                >
                  {t(labelKey)}
                </Button>
              ))}
            </div>
          ) : undefined
        }
      >
        {detailStop && (() => {
          const isServiceStop = detailStop.type === "accommodation" || detailStop.type === "restaurant";
          const rawDetailPhoto = isServiceStop ? "" : detailStop.image;
          const detailPhoto = failedStopImageIds.has(detailStop.id) ? "" : rawDetailPhoto;
          const DetailIcon =
            detailStop.id === ORIGIN_STOP_ID
              ? MapPin
              : detailStop.type === "accommodation"
                ? BedDouble
                : detailStop.type === "restaurant"
                  ? Utensils
                  : MapPin;
          return (
            <div className={styles.stopDetail}>
              {detailPhoto ? (
                <div className={styles.stopDetailImageWrap}>
                  <SafeImage
                    src={detailPhoto}
                    alt={detailStop.name}
                    fill
                    className={styles.stopDetailImage}
                    loading="eager"
                    onError={() =>
                      setFailedStopImageIds((prev) => {
                        if (prev.has(detailStop.id)) return prev;
                        return new Set(prev).add(detailStop.id);
                      })
                    }
                  />
                </div>
              ) : (
                <div className={styles.stopDetailIcon}>
                  <DetailIcon size={30} aria-hidden />
                </div>
              )}
              <p>{detailStop.description}</p>
              {detailStop.cost && (
                <div className={styles.stopDetailCost}>
                  <Banknote size={15} aria-hidden />
                  <span>
                    {detailStop.cost.minAmount != null && detailStop.cost.maxAmount != null
                      ? `${detailStop.cost.minAmount}-${detailStop.cost.maxAmount} ${detailStop.cost.currency}`
                      : `${detailStop.cost.amount} ${detailStop.cost.currency}`}
                  </span>
                </div>
              )}
              {detailStop.tags.length > 0 && (
                <div className={styles.tags}>
                  {detailStop.tags.map((tag) => {
                    const Icon = tagIcon(tag.id);
                    return (
                      <Badge key={tag.id} tone={tag.tone ?? "neutral"} size="sm">
                        {Icon && <Icon size={12} aria-hidden />}
                        {t(tag.labelKey)}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={!!editTimeStop}
        onClose={() => setEditTimeStop(null)}
        title={t("tripWorkspace.route.editTime")}
        subtitle={editTimeStop?.name}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setEditTimeStop(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={saveStopTime}>
              {t("common.save")}
            </Button>
          </div>
        }
      >
        <Input
          type="time"
          label={t("tripWorkspace.route.stopTime")}
          value={draftTime}
          onChange={(e) => setDraftTime(e.target.value)}
        />
      </Modal>

      <Modal
        open={legPickerIndex != null}
        onClose={() => setLegPickerIndex(null)}
        title={t("tripWorkspace.route.selectTransport")}
        subtitle={
          legPickerIndex != null
            ? `${stops[legPickerIndex]?.name ?? ""} → ${stops[legPickerIndex + 1]?.name ?? ""}`
            : undefined
        }
      >
        {legPickerIndex != null && legPickerIndex >= 0 && displayLegs[legPickerIndex] && (
          <div className={styles.transportPicker}>
            <p className={styles.transportPickerHint}>
              {t("tripWorkspace.route.selectTransportHint")}
            </p>
            <div className={styles.transportModes}>
              {getLegModeOptions(displayLegs[legPickerIndex]).map((option) => {
                const Icon = legModeIcon(option.mode);
                const isActive = displayLegs[legPickerIndex]?.mode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    className={cn(styles.transportModeBtn, isActive && styles.transportModeBtnActive)}
                    onClick={() => void applyLegSelection(option.mode)}
                    disabled={updatingLegMode}
                  >
                    <Icon size={16} aria-hidden />
                    <span className={styles.transportModeLabel}>
                      {t(option.labelKey)}
                      <span className={styles.transportModeMeta}>
                        {option.duration} · {option.distance}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
