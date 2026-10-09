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
  Train,
  Trash2,
  Utensils,
  X,
  List,
  GripVertical,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
import {
  addLocationSelection,
  removeLocationSelection,
  saveTripRoute,
  updateLocationSelection,
  useParticipantTransport,
  useTripLocations,
  useTripRoute,
} from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { emitTripSync, onTripSyncMany } from "@/lib/tripSyncBus";
import {
  buildExternalMapPlaceUrl,
  buildExternalMapRouteUrl,
  type ExternalMapProvider,
} from "@/lib/externalMapLinks";
import {
  buildOriginLegSegments,
  buildOriginStop,
  computeLegMetrics,
  enrichRouteLegsWithRouting,
  formatRouteDistance,
  formatRouteDuration,
  ORIGIN_STOP_ID,
  type OriginLegSegment,
} from "@/lib/routeLegRouting";
import { TripRouteSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import { useParticipantTransportRealtime } from "@/hooks/useParticipantTransportRealtime";
import type { ParticipantTransportSnapshot } from "@/types/participantTransport";
import { estimateTransportMetrics } from "@/lib/transportEstimator";
import { buildRouteEventSuggestions, buildRouteNearbySuggestions, haversineDistanceKm, type RouteCorridorSegment, type RouteNearbySuggestion } from "@/lib/routeNearbySuggestions";
import { allEvents } from "@/landing/data/eventsData";
import { useCmsEvents } from "@/landing/lib/cmsContent";
import type { TripGoal } from "@/onboarding/onboardingTypes";
import styles from "./TripRouteView.module.scss";

const TripRouteMap = dynamic(
  () => import("./TripRouteMap").then((m) => ({ default: m.TripRouteMap })),
  { ssr: false, loading: () => <Loader className={styles.mapLoading} /> }
);

interface TripRouteViewProps {
  tripId: string;
}

const VALID_TRIP_GOALS = new Set<TripGoal>([
  "gastro",
  "castles",
  "nature",
  "active",
  "culture",
  "family",
]);

function normalizeTripGoals(values: Array<string | null | undefined>): TripGoal[] {
  return [...new Set(values.filter((value): value is TripGoal => Boolean(value && VALID_TRIP_GOALS.has(value as TripGoal))))];
}

function isPrimaryRouteStop(stop: RouteStop): boolean {
  return stop.id !== ORIGIN_STOP_ID
    && stop.type !== "free-day"
    && stop.type !== "accommodation"
    && stop.type !== "restaurant";
}

function suggestionInsertionPlacement(
  currentStops: RouteStop[],
  suggestion: RouteNearbySuggestion,
): { stopIndex: number; selectionPosition: number } {
  const primary = currentStops
    .map((stop, index) => ({ stop, index }))
    .filter(({ stop }) => isPrimaryRouteStop(stop));

  if (primary.length === 0) return { stopIndex: currentStops.length, selectionPosition: 0 };

  const anchorIndex = currentStops.findIndex((stop) => stop.id === suggestion.anchorFromStopId);
  if (anchorIndex >= 0) {
    const selectionPosition = primary.filter(({ index }) => index <= anchorIndex).length;
    const nextPrimary = primary.find(({ index }) => index > anchorIndex);
    return {
      stopIndex: nextPrimary?.index ?? currentStops.length,
      selectionPosition,
    };
  }

  // Fallback for a stale/missing leg anchor: insert where the additional
  // straight-line detour is smallest. This is deterministic and much safer
  // than "nearest stop + 1", which can append a mid-route place to the end.
  let bestPosition = 0;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let position = 0; position <= primary.length; position += 1) {
    let cost = 0;
    if (position === 0) {
      cost = haversineDistanceKm(suggestion.coordinates, primary[0]!.stop.coordinates);
    } else if (position === primary.length) {
      cost = haversineDistanceKm(primary[primary.length - 1]!.stop.coordinates, suggestion.coordinates);
    } else {
      const before = primary[position - 1]!.stop.coordinates;
      const after = primary[position]!.stop.coordinates;
      cost = haversineDistanceKm(before, suggestion.coordinates)
        + haversineDistanceKm(suggestion.coordinates, after)
        - haversineDistanceKm(before, after);
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestPosition = position;
    }
  }

  return {
    stopIndex: bestPosition >= primary.length ? currentStops.length : primary[bestPosition]!.index,
    selectionPosition: bestPosition,
  };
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

function reorderStopsIntoExistingSchedule(
  currentStops: RouteStop[],
  activeId: string,
  overId: string,
): RouteStop[] | null {
  const oldIndex = currentStops.findIndex((stop) => stop.id === activeId);
  const newIndex = currentStops.findIndex((stop) => stop.id === overId);
  if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return null;
  const activeStop = currentStops[oldIndex];
  const overStop = currentStops[newIndex];
  if (!activeStop || !overStop || activeStop.type === "free-day" || overStop.type === "free-day") return null;

  // Moving a route point means moving it into the destination schedule slot,
  // not carrying its old day/time to a different place in the route. This
  // keeps route order and calendar chronology identical after the server
  // rebuilds the calendar from the direct route write.
  const scheduleSlots = currentStops.map((stop) => ({ day: stop.day, time: stop.time }));
  return arrayMove(currentStops, oldIndex, newIndex).map((stop, index) => ({
    ...stop,
    day: scheduleSlots[index]?.day ?? stop.day,
    time: scheduleSlots[index]?.time ?? stop.time,
    showStart: index === 0,
  }));
}

function SortableTimelineItem({
  stop,
  disabled,
  label,
  children,
}: {
  stop: RouteStop;
  disabled: boolean;
  label: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: stop.id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(styles.timelineItem, isDragging && styles.timelineItemDragging)}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      {!disabled && (
        <button
          type="button"
          className={styles.routeDragHandle}
          {...attributes}
          {...listeners}
          aria-label={label}
          title={label}
          onClick={(event) => event.stopPropagation()}
        >
          <GripVertical size={16} />
        </button>
      )}
      {children}
    </div>
  );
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
  const searchParams = useSearchParams();
  const focusStopId = searchParams.get("focusStop")?.trim() || null;
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { user, isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const currentMembershipId = useMemo(
    () => trip?.members?.find((member) => member.id === user?.id)?.membershipId ?? null,
    [trip?.members, user?.id]
  );
  const { data: apiRoute, isLoading, hasLoaded, refetch } = useTripRoute(tripId);
  const {
    data: tripLocations,
    isLoading: locationsLoading,
    hasLoaded: locationsLoaded,
    error: locationsError,
    refetch: refetchLocations,
  } = useTripLocations(isGuest ? "" : tripId);
  const {
    data: participantTransportData,
    refetch: refetchParticipantTransport,
  } = useParticipantTransport(isGuest ? "" : tripId);
  const [participantSnapshot, setParticipantSnapshot] = useState<ParticipantTransportSnapshot | null>(null);
  useEffect(() => {
    setParticipantSnapshot(participantTransportData);
  }, [participantTransportData]);
  useParticipantTransportRealtime(isGuest ? null : tripId, refetchParticipantTransport);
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

    // Empty server route is authoritative. Do not resurrect stale wizard or
    // client-only route points after the user has removed them.
    setStops([]);
    setLegs([]);
    setActiveStopId(null);
    setStopTimes({});
  }, [apiRoute, hasLoaded, isGuest, t]);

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
    // The trip departure point is part of the canonical route for both solo
    // and group trips. Participant transport layers may add personal origins,
    // but they must not hide the route's shared start marker.
    if (!departure?.label?.trim()) return null;
    return buildOriginStop(
      departure,
      t("tripWorkspace.route.myLocation")
    );
  }, [departure, t]);
  const firstRealStop = useMemo(
    () => stops.find((stop) => stop.type !== "free-day") ?? null,
    [stops]
  );

  useEffect(() => {
    if (!originStop || !firstRealStop) {
      setOriginLegSegments([]);
      return;
    }

    let cancelled = false;
    const transport = trip?.creationState?.transport;

    void buildOriginLegSegments(originStop, firstRealStop, i18n.language, {
      preferredTransport: transport?.preferredTransport,
    }).then((segments) => {
      if (!cancelled) setOriginLegSegments(segments);
    });

    return () => {
      cancelled = true;
    };
  }, [firstRealStop, originStop, trip?.creationState?.transport, i18n.language]);

  const [legPickerIndex, setLegPickerIndex] = useState<number | null>(null);
  const [updatingLegMode, setUpdatingLegMode] = useState(false);
  const [activeStopId, setActiveStopId] = useState<string | null>(null);
  const [routeSegments, setRouteSegments] = useState<RouteCorridorSegment[]>([]);
  const [nearbySuggestions, setNearbySuggestions] = useState<RouteNearbySuggestion[]>([]);
  const [eventSuggestions, setEventSuggestions] = useState<RouteNearbySuggestion[]>([]);
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  const [suggestionBusyId, setSuggestionBusyId] = useState<string | null>(null);
  const [mapsMenuStopId, setMapsMenuStopId] = useState<string | null>(null);
  const [routeMapsMenuOpen, setRouteMapsMenuOpen] = useState(false);
  const [stopTimes, setStopTimes] = useState<Record<string, string>>({});
  const [failedStopImageIds, setFailedStopImageIds] = useState<Set<string>>(() => new Set());
  const [mobileView, setMobileView] = useState<"map" | "list">("list");
  const [menuStop, setMenuStop] = useState<RouteStop | null>(null);
  const [detailStop, setDetailStop] = useState<RouteStop | null>(null);
  const [editTimeStop, setEditTimeStop] = useState<RouteStop | null>(null);
  const [draftTime, setDraftTime] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [reorderingStops, setReorderingStops] = useState(false);
  const routeSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!focusStopId || stops.length === 0) return;
    const focusedStop = stops.find((stop) => stop.id === focusStopId && stop.type !== "free-day");
    if (!focusedStop) return;

    setActiveStopId(focusedStop.id);
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(`route-stop-${encodeURIComponent(focusedStop.id)}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusStopId, stops]);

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
    () => (originStop ? [originStop, ...stops] : stops).filter((stop) => stop.type !== "free-day"),
    [originStop, stops]
  );
  const allMapExportStops = routeMapStops;
  const selectedTripGoals = useMemo(
    () => normalizeTripGoals([
      ...(trip?.creationState?.selectedTripGoals ?? []),
      trip?.creationState?.selectedTripGoal,
    ]),
    [trip?.creationState?.selectedTripGoal, trip?.creationState?.selectedTripGoals]
  );
  const customTripWish = trip?.creationState?.customTripGoal?.trim() ?? "";
  const cmsEvents = useCmsEvents(allEvents);
  const dismissedEventIds = useMemo(
    () => trip?.creationState?.routePlanning?.dismissedSuggestedEventIds ?? [],
    [trip?.creationState?.routePlanning?.dismissedSuggestedEventIds]
  );
  const dismissedSuggestionIds = useMemo(
    () => trip?.creationState?.routePlanning?.dismissedSuggestedPlaceIds ?? [],
    [trip?.creationState?.routePlanning?.dismissedSuggestedPlaceIds]
  );
  const excludedSuggestionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const stop of routeMapStops) {
      ids.add(stop.id);
      if (stop.id.startsWith("route-event-")) ids.add(stop.id.slice("route-event-".length));
      for (const tag of stop.tags ?? []) {
        if (typeof tag?.id === "string" && tag.id.startsWith("route-event:")) ids.add(tag.id.slice("route-event:".length));
      }
      if (stop.placeId) ids.add(stop.placeId);
      if (stop.place_id) ids.add(stop.place_id);
    }
    for (const selection of tripLocations?.selected ?? []) ids.add(selection.id);
    return [...ids];
  }, [routeMapStops, tripLocations?.selected]);
  const routeCorridorKey = useMemo(
    () => routeSegments
      .map((segment) => `${segment.legId}:${segment.points
        .map((point) => `${point[0].toFixed(5)},${point[1].toFixed(5)}`)
        .join(";")}`)
      .join("|"),
    [routeSegments]
  );

  const handleRouteGeometryChange = useCallback((segments: RouteCorridorSegment[]) => {
    setRouteSegments(segments);
  }, []);

  useEffect(() => {
    if (!routeCorridorKey || routeSegments.length === 0 || stops.length === 0) {
      setNearbySuggestions([]);
      setEventSuggestions([]);
      setActiveSuggestionId(null);
      return;
    }

    let cancelled = false;
    void buildRouteNearbySuggestions({
      routeSegments,
      goals: selectedTripGoals,
      customWish: customTripWish,
      locale: i18n.language,
      excludedIds: excludedSuggestionIds,
      dismissedIds: dismissedSuggestionIds,
      radiusKm: 10,
      limit: 5,
    })
      .then((suggestions) => {
        if (cancelled) return;
        setNearbySuggestions(suggestions);
        setActiveSuggestionId((current) =>
          current && suggestions.some((suggestion) => suggestion.id === current) ? current : null
        );
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("[route] nearby suggestion load failed", error);
        setNearbySuggestions([]);
        setActiveSuggestionId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [
    customTripWish,
    dismissedSuggestionIds,
    excludedSuggestionIds,
    i18n.language,
    routeCorridorKey,
    routeSegments,
    selectedTripGoals,
    stops.length,
  ]);

  const tripStartForEvents = trip?.startDate ?? trip?.creationState?.travelDates?.departureDate ?? trip?.creationState?.travelDates?.startDate;
  const tripEndForEvents = trip?.endDate ?? trip?.creationState?.travelDates?.returnDate ?? trip?.creationState?.travelDates?.endDate ?? tripStartForEvents;

  useEffect(() => {
    if (!routeCorridorKey || routeSegments.length === 0 || !tripStartForEvents) {
      setEventSuggestions([]);
      return;
    }
    setEventSuggestions(buildRouteEventSuggestions({
      routeSegments,
      events: cmsEvents,
      tripStartDate: tripStartForEvents,
      tripEndDate: tripEndForEvents,
      excludedIds: [...excludedSuggestionIds, ...dismissedEventIds],
      radiusKm: 10,
      limit: 12,
    }));
  }, [cmsEvents, dismissedEventIds, excludedSuggestionIds, routeCorridorKey, routeSegments, tripEndForEvents, tripStartForEvents]);

  const mapSuggestions = useMemo(
    () => [...nearbySuggestions, ...eventSuggestions]
      .sort((left, right) => left.routeProgressRatio - right.routeProgressRatio),
    [eventSuggestions, nearbySuggestions],
  );

  const openStopInExternalMap = useCallback((stop: RouteStop, provider: ExternalMapProvider) => {
    const url = buildExternalMapPlaceUrl(provider, stop.coordinates);
    window.open(url, "_blank", "noopener,noreferrer");
    setMapsMenuStopId(null);
  }, []);

  const handleMapStopSelect = useCallback((stopId: string) => {
    setActiveStopId(stopId || null);
    if (stopId) setActiveSuggestionId(null);
  }, []);

  const handleMapSuggestionSelect = useCallback((suggestionId: string) => {
    setActiveSuggestionId(suggestionId || null);
    if (suggestionId) setActiveStopId(null);
  }, []);

  const handleMapStopDetails = useCallback((stopId: string) => {
    const stop = routeMapStops.find((item) => item.id === stopId || item.placeId === stopId);
    if (stop) setDetailStop(stop);
  }, [routeMapStops]);

  const handleDismissNearbySuggestion = useCallback(async (suggestion: RouteNearbySuggestion) => {
    if (suggestionBusyId) return;
    const isEvent = suggestion.kind === "event";
    const previousSuggestions = isEvent ? eventSuggestions : nearbySuggestions;
    const routePlanning = trip?.creationState?.routePlanning ?? {
      routeInitialized: true,
      selectedRouteStops: [],
      servicePlaceIds: [],
      selectedServiceStops: [],
      recommendedPlaceIds: [],
      selectedPlaceModalId: null,
      lastAlesyaQuery: "",
      dismissedSuggestedPlaceIds: [],
      dismissedSuggestedEventIds: [],
    };
    const key = isEvent ? "dismissedSuggestedEventIds" : "dismissedSuggestedPlaceIds";
    const nextDismissed = [...new Set([
      ...(routePlanning[key] ?? []),
      suggestion.id,
    ])];

    setSuggestionBusyId(suggestion.id);
    if (isEvent) setEventSuggestions((current) => current.filter((item) => item.id !== suggestion.id));
    else setNearbySuggestions((current) => current.filter((item) => item.id !== suggestion.id));
    setActiveSuggestionId(null);
    try {
      await useTripsStore.getState().patchCreationState(tripId, {
        routePlanning: {
          ...routePlanning,
          [key]: nextDismissed,
        },
      });
      showToast.info(t("tripWorkspace.route.nearbySuggestion.dismissed", { name: suggestion.name }));
    } catch {
      if (isEvent) setEventSuggestions(previousSuggestions);
      else setNearbySuggestions(previousSuggestions);
      showToast.error(t("tripWorkspace.route.nearbySuggestion.dismissError"));
    } finally {
      setSuggestionBusyId(null);
    }
  }, [eventSuggestions, nearbySuggestions, suggestionBusyId, t, trip?.creationState?.routePlanning, tripId]);

  const handleAddNearbySuggestion = useCallback(async (suggestion: RouteNearbySuggestion) => {
    if (suggestionBusyId) return;
    setSuggestionBusyId(suggestion.id);

    try {
      const placement = suggestionInsertionPlacement(stops, suggestion);
      if (suggestion.kind === "event") {
        // CMS event IDs are not catalog POI IDs. Save an explicit custom route
        // stop; the existing route API will rebuild its calendar entry atomically.
        const eventStart = suggestion.eventStartDate?.slice(0, 10);
        const eventEnd = suggestion.eventEndDate?.slice(0, 10) || eventStart;
        const tripStart = tripStartForEvents?.slice(0, 10);
        const tripEnd = tripEndForEvents?.slice(0, 10) || tripStart;
        if (!eventStart || !eventEnd || !tripStart || !tripEnd) throw new Error("EVENT_DATE_MISSING");
        const date = eventStart > tripStart ? eventStart : tripStart;
        if (date > eventEnd || date > tripEnd) throw new Error("EVENT_OUTSIDE_TRIP");
        const dayNumber = (value: string) => {
          const [y, m, d] = value.split("-").map(Number);
          return Date.UTC(y!, m! - 1, d!);
        };
        const day = Math.max(1, Math.round((dayNumber(date) - dayNumber(tripStart)) / 86400000) + 1);
        const scheduleAnchor = placement.stopIndex > 0 ? stops[placement.stopIndex - 1] : stops[0];
        const eventTime = suggestion.eventTime?.match(/\b([01]\d|2[0-3]):([0-5]\d)\b/);
        const newStop: RouteStop = {
          id: `route-event-${suggestion.id}`,
          type: "custom",
          day,
          time: eventTime ? `${eventTime[1]}:${eventTime[2]}` : scheduleAnchor?.time ?? "12:00",
          name: suggestion.name,
          description: suggestion.description,
          coordinates: suggestion.coordinates,
          image: suggestion.image,
          tags: [{ id: `route-event:${suggestion.id}`, labelKey: "tripWorkspace.calendar.types.activity" }],
          source: "user-choice",
        };
        if (excludedSuggestionIds.includes(suggestion.id)) throw new Error("EVENT_ALREADY_ADDED");
        const nextStops = [...stops.slice(0, placement.stopIndex), newStop, ...stops.slice(placement.stopIndex)];
        const nextLegs = rebuildLegsForStops(nextStops, legs);
        if (isGuest) {
          setStops(nextStops);
          setLegs(nextLegs);
          setDisplayLegs(nextLegs);
        } else {
          await ensureTripOnServer(tripId);
          await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
          dispatchItineraryUpdated(tripId);
          await refetch();
        }
      } else if (isGuest) {
        const scheduleAnchor = placement.stopIndex > 0 ? stops[placement.stopIndex - 1] : stops[0];
        const newStop: RouteStop = {
          id: suggestion.id,
          placeId: suggestion.id,
          type: "attraction",
          day: scheduleAnchor?.day ?? 1,
          time: scheduleAnchor?.time ?? "12:00",
          name: suggestion.name,
          description: suggestion.description,
          coordinates: suggestion.coordinates,
          image: suggestion.image,
          tags: [],
          source: "site-places",
        };
        const nextStops = [...stops.slice(0, placement.stopIndex), newStop, ...stops.slice(placement.stopIndex)];
        const nextLegs = rebuildLegsForStops(nextStops, legs);
        setStops(nextStops);
        setLegs(nextLegs);
        setDisplayLegs(nextLegs);
      } else {
        await ensureTripOnServer(tripId);
        await addLocationSelection(
          tripId,
          suggestion.id,
          "manual",
          currentMembershipId ? [currentMembershipId] : undefined,
          placement.selectionPosition,
        );
        emitTripSync({
          type: "location:added",
          tripId,
          place: {
            id: suggestion.id,
            name: suggestion.name,
            description: suggestion.description,
            coordinates: suggestion.coordinates,
            image: suggestion.image,
          },
        });
        dispatchItineraryUpdated(tripId);
        await Promise.all([refetch(), refetchLocations()]);
      }

      if (suggestion.kind === "event") {
        setEventSuggestions((current) => current.filter((item) => item.id !== suggestion.id));
      } else {
        setNearbySuggestions((current) => current.filter((item) => item.id !== suggestion.id));
      }
      setActiveSuggestionId(null);
      showToast.success(t("tripWorkspace.route.nearbySuggestion.added", { name: suggestion.name }));
    } catch {
      showToast.error(t("tripWorkspace.route.nearbySuggestion.addError"));
    } finally {
      setSuggestionBusyId(null);
    }
  }, [
    currentMembershipId,
    excludedSuggestionIds,
    isGuest,
    legs,
    refetch,
    refetchLocations,
    stops,
    suggestionBusyId,
    t,
    tripEndForEvents,
    tripStartForEvents,
    tripId,
  ]);

  const persistReorderedStops = useCallback(async (activeId: string, overId: string) => {
    if (reorderingStops) return;
    const nextStops = reorderStopsIntoExistingSchedule(stops, activeId, overId);
    if (!nextStops) return;

    const previousStops = stops;
    const previousLegs = legs;
    const rebuiltLegs = rebuildLegsForStops(nextStops, legs);
    setReorderingStops(true);
    setStops(nextStops);
    setLegs(rebuiltLegs);
    setDisplayLegs(rebuiltLegs);
    setStopTimes(Object.fromEntries(nextStops.map((stop) => [stop.id, stop.time])));

    try {
      const nextLegs = await enrichRouteLegsWithRouting(nextStops, rebuiltLegs, i18n.language).catch(() => rebuiltLegs);
      setLegs(nextLegs);
      setDisplayLegs(nextLegs);
      if (!isGuest) {
        await ensureTripOnServer(tripId);
        // Direct route write is canonical: the server rebuilds calendar in the
        // same transaction and broadcasts route/calendar update events.
        await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
        dispatchItineraryUpdated(tripId);
        await Promise.all([refetch(), refetchLocations()]);
      }
      showToast.success(t("tripWorkspace.route.orderSaved", { defaultValue: "Порядок маршрута обновлён" }));
    } catch {
      setStops(previousStops);
      setLegs(previousLegs);
      setDisplayLegs(previousLegs);
      setStopTimes(Object.fromEntries(previousStops.map((stop) => [stop.id, stop.time])));
      showToast.error(t("tripWorkspace.route.orderSaveError", { defaultValue: "Не удалось изменить порядок маршрута" }));
    } finally {
      setReorderingStops(false);
    }
  }, [i18n.language, isGuest, legs, refetch, refetchLocations, reorderingStops, stops, t, tripId]);

  const handleRouteDragEnd = useCallback(({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    void persistReorderedStops(String(active.id), String(over.id));
  }, [persistReorderedStops]);

  const handleMapStopReorder = useCallback((activeId: string, overId: string) => {
    void persistReorderedStops(activeId, overId);
  }, [persistReorderedStops]);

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

  const legPickerOptions = useMemo(() => {
    if (legPickerIndex == null || legPickerIndex < 0) return [];
    const leg = displayLegs[legPickerIndex];
    const fromStop = stops[legPickerIndex];
    const toStop = stops[legPickerIndex + 1];
    if (!leg || !fromStop || !toStop) return [];

    const from = { lat: fromStop.coordinates[0], lon: fromStop.coordinates[1] };
    const to = { lat: toStop.coordinates[0], lon: toStop.coordinates[1] };
    return getLegModeOptions(leg).map((option) => {
      const estimate = estimateTransportMetrics(from, to, option.mode);
      if (!estimate) return option;
      return {
        ...option,
        duration: `≈${formatRouteDuration(estimate.durationMinutes * 60, i18n.language)}`,
        distance: `≈${formatRouteDistance(estimate.distanceKm * 1000, i18n.language)}`,
        via: estimate.via,
      };
    });
  }, [displayLegs, i18n.language, legPickerIndex, stops]);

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
              via: metrics?.via,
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

    const catalog = tripLocations?.selected ?? [];
    const selected = catalog.map((selection) => selection.id);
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
      try {
        if (isGuest) {
          const nextStops = stops.filter((item) => item.id !== stop.id);
          setStops(nextStops);
          setLegs(rebuildLegsForStops(nextStops, legs));
        } else {
          const selection = catalog.find((item) => item.id === catalogId);
          if (!selection) throw new Error("Activity selection not found");
          const legacyMembershipId = selection.addedBy
            ? trip?.members?.find((member) => member.id === selection.addedBy)?.membershipId
            : undefined;
          const assignedMembershipIds = selection.assignedMembershipIds.length > 0
            ? selection.assignedMembershipIds
            : legacyMembershipId
              ? [legacyMembershipId]
              : [];
          const selectedByCurrentMember = currentMembershipId
            ? assignedMembershipIds.includes(currentMembershipId)
            : false;

          if (!selectedByCurrentMember) {
            const canRemoveLegacyGroupSelection =
              trip?.permissions?.role === "organizer" && assignedMembershipIds.length === 0;
            if (!canRemoveLegacyGroupSelection) {
              showToast.info(t("tripWorkspace.route.stopSelectedByAnotherParticipant"));
              return;
            }
          }

          await ensureTripOnServer(tripId);
          const nextAssignments = currentMembershipId
            ? assignedMembershipIds.filter((membershipId) => membershipId !== currentMembershipId)
            : [];
          if (assignedMembershipIds.length === 0 || nextAssignments.length === 0) {
            await removeLocationSelection(tripId, selection.selectionId, selection.revision);
          } else {
            await updateLocationSelection(tripId, selection.selectionId, {
              revision: selection.revision,
              assignedMembershipIds: nextAssignments,
            });
          }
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
        id={`route-stop-${encodeURIComponent(stop.id)}`}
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
            {originStop && (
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
            <DndContext sensors={routeSensors} collisionDetection={closestCenter} onDragEnd={handleRouteDragEnd}>
              <SortableContext items={stops.map((stop) => stop.id)} strategy={verticalListSortingStrategy}>
                {stops.map((stop, index) => (
                  <SortableTimelineItem
                    key={stop.id}
                    stop={stop}
                    disabled={reorderingStops || stop.type === "free-day"}
                    label={t("tripWorkspace.route.reorderStop", { defaultValue: "Перетащить точку маршрута" })}
                  >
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
                      {renderStopCard(stop, index + 1)}
                      {displayLegs[index] && renderLegBlock(displayLegs[index]!, index)}
                    </div>
                  </SortableTimelineItem>
                ))}
              </SortableContext>
            </DndContext>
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
              stops={routeMapStops}
              legs={
                originStop && firstRealStop && originLegSegments[0]
                  ? [
                      {
                        id: `leg-${ORIGIN_STOP_ID}-${firstRealStop.id}`,
                        fromStopId: ORIGIN_STOP_ID,
                        toStopId: firstRealStop.id,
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
              onStopDetails={handleMapStopDetails}
              onStopReorder={handleMapStopReorder}
              participantPlans={participantSnapshot?.plans ?? []}
              suggestions={mapSuggestions}
              activeSuggestionId={activeSuggestionId}
              suggestionBusyId={suggestionBusyId}
              onSuggestionSelect={handleMapSuggestionSelect}
              onSuggestionAdd={handleAddNearbySuggestion}
              onSuggestionDismiss={handleDismissNearbySuggestion}
              onRouteGeometryChange={handleRouteGeometryChange}
            />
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
              {legPickerOptions.map((option) => {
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
