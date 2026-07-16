"use client";

import dynamic from "next/dynamic";
import {
  Banknote,
  MapPin,
  BedDouble,
  Bus,
  Car,
  ChevronDown,
  Download,
  ExternalLink,
  Footprints,
  ImagePlus,
  Map,
  MoreHorizontal,
  Plane,
  Plus,
  Sparkles,
  Ticket,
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
  applyLegModeOption,
  bookingsForLegMode,
  getLegModeOptions,
  type RouteLeg,
  type RouteLegMode,
  type RouteStop,
} from "@/types/tripRoute";
import { exportTripRoutePlanToPDF } from "@/lib/pdfExport";
import { formatDisplayDate } from "@/lib/dateUtils";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { catalogCleanName } from "@/lib/catalogLocations";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useTripBookings, useTripRoute, saveLocationSelections, saveTripRoute, useTripLocations } from "@/hooks/useTripWorkspaceSections";
import type { SavedTransportBooking } from "@/types/tripTransportBooking";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated, matchCatalogLocationId } from "@/lib/tripItineraryEvents";
import { onTripSyncMany } from "@/lib/tripSyncBus";
import { buildRoutePlanFromPlaces } from "@/lib/tripLocationRouteSync";
import {
  buildRoutePlanFromOnboardingStops,
  materializeOnboardingRoute,
} from "@/lib/materializeOnboardingRoute";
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
  if (id === "tickets") return Ticket;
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

function cleanRouteStopName(stop: RouteStop): RouteStop {
  return {
    ...stop,
    name: catalogCleanName(stop.name, stop.id),
  };
}

function cleanRouteStops(stops: RouteStop[]): RouteStop[] {
  return stops.map(cleanRouteStopName);
}

function hasVisitStops(stops: RouteStop[]): boolean {
  return stops.some((stop) => stop.id === ORIGIN_STOP_ID || stop.type === "attraction" || !stop.type);
}

function routePointLooksLikeVisit(point: { id: string; name?: string; description?: string }): boolean {
  const haystack = `${point.id} ${point.name ?? ""} ${point.description ?? ""}`.toLowerCase();
  return !/(accommodation|lunch|dinner|restaurant|meal|hotel|overnight)/i.test(haystack);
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
  const TriggerIcon = icon === "map" ? Map : ExternalLink;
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
  const { data: apiBookings } = useTripBookings(isGuest ? "" : tripId);
  const {
    data: tripLocations,
    isLoading: locationsLoading,
    hasLoaded: locationsLoaded,
    error: locationsError,
    refetch: refetchLocations,
  } = useTripLocations(isGuest ? "" : tripId);

  const resolveRouteBooking = useCallback(
    (id: string | undefined): SavedTransportBooking | undefined => {
      if (!id) return undefined;
      const saved = apiBookings?.saved;
      if (!Array.isArray(saved)) return undefined;
      const row = saved.find((item) => {
        if (!item || typeof item !== "object") return false;
        return (item as { id?: string }).id === id;
      }) as Record<string, unknown> | undefined;
      if (!row) return undefined;
      return {
        id: String(row.id),
        offerId: String(row.offerId ?? row.offer_id ?? ""),
        mode: (row.transportMode ?? row.transport_mode ?? row.mode ?? "bus") as SavedTransportBooking["mode"],
        title: String(row.title ?? ""),
        date: String(row.date ?? ""),
        status: "confirmed",
        amount: String(row.amount ?? ""),
        details: String(row.description ?? row.details ?? ""),
      };
    },
    [apiBookings]
  );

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
      "booking:added": (event) => {
        if (event.tripId !== tripId) return;
        void refetch();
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
  }, [trip]);

  useEffect(() => {
    if (isGuest || materializedOnboardingRouteRef.current || !tripId || !trip) return;
    if (((apiRoute?.stops as RouteStop[] | undefined) ?? []).length > 0) return;

    const rawStops = trip.creationState?.routePlanning?.selectedRouteStops ?? [];
    if (rawStops.length === 0) return;

    materializedOnboardingRouteRef.current = true;
    void materializeOnboardingRoute(tripId, rawStops, {
      tripDays: tripDurationDaysFromTrip(trip),
      locale: i18n.language,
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
  }, [apiRoute?.stops, i18n.language, isGuest, refetch, refetchLocations, routeEnhancementOptions, trip, tripId]);

  useEffect(() => {
    if (isGuest) return;
    const apiStops = (apiRoute?.stops as RouteStop[] | undefined) ?? [];
    const apiLegs = (apiRoute?.legs as RouteLeg[] | undefined) ?? [];

    // Prefer local store only while optimistic adds are ahead of the server
    // (user toggled a location; API has not caught up yet).
    const storePoints = (trip?.routePoints ?? []).filter(routePointLooksLikeVisit);
    const useStoreFallback =
      storePoints.length > 0 &&
      (apiStops.length === 0 || storePoints.length > apiStops.length);

    if (useStoreFallback) {
      const plan = buildRoutePlanFromPlaces(
        storePoints.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description ?? "",
          coordinates: p.coordinates,
        })),
        tripDurationDaysFromTrip(trip),
        routeEnhancementOptions
      );
      setStops(cleanRouteStops(plan.stops));
      setLegs(plan.legs);
      setActiveStopId((current) => current ?? plan.stops[0]?.id ?? null);
      setStopTimes(Object.fromEntries(plan.stops.map((s) => [s.id, s.time])));
      return;
    }

    if (apiStops.length === 0) {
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
        setStops(cleanRouteStops(plan.stops));
        setLegs(plan.legs);
        setActiveStopId((current) => current ?? plan.stops[0]?.id ?? null);
        setStopTimes(Object.fromEntries(plan.stops.map((s) => [s.id, s.time])));
        return;
      }

      const selected = (tripLocations?.selected ?? []) as Array<{
        id: string;
        name: string;
        description?: string;
        coordinates: [number, number];
        image?: string;
      }>;
      if (selected.length > 0) {
        const plan = buildRoutePlanFromPlaces(
          selected.map((place) => ({
            id: place.id,
            name: catalogCleanName(place.name, place.id),
            description: place.description ?? "",
            coordinates: place.coordinates,
            image: place.image,
          })),
          tripDurationDaysFromTrip(trip),
          routeEnhancementOptions
        );
        setStops(cleanRouteStops(plan.stops));
        setLegs(plan.legs);
        setActiveStopId((current) => current ?? plan.stops[0]?.id ?? null);
        setStopTimes(Object.fromEntries(plan.stops.map((s) => [s.id, s.time])));
        return;
      }

      const rawStops = trip?.creationState?.routePlanning?.selectedRouteStops ?? [];
      if (rawStops.length > 0) {
        let cancelled = false;
        void buildRoutePlanFromOnboardingStops(
          rawStops,
          tripDurationDaysFromTrip(trip),
          i18n.language,
          routeEnhancementOptions,
        ).then((onboardingPlan) => {
          if (cancelled || !onboardingPlan) return;
          setStops(cleanRouteStops(onboardingPlan.stops));
          setLegs(onboardingPlan.legs);
          setActiveStopId((current) => current ?? onboardingPlan.stops[0]?.id ?? null);
          setStopTimes(Object.fromEntries(onboardingPlan.stops.map((s) => [s.id, s.time])));
        });
        return () => {
          cancelled = true;
        };
      }
    }

    if (apiStops.length > 0 && !hasVisitStops(apiStops)) {
      const rawStops = trip?.creationState?.routePlanning?.selectedRouteStops ?? [];
      if (rawStops.length > 0) {
        let cancelled = false;
        void buildRoutePlanFromOnboardingStops(
          rawStops,
          tripDurationDaysFromTrip(trip),
          i18n.language,
          routeEnhancementOptions,
        ).then((onboardingPlan) => {
          if (cancelled || !onboardingPlan) return;
          setStops(cleanRouteStops(onboardingPlan.stops));
          setLegs(onboardingPlan.legs);
          setActiveStopId((current) => current ?? onboardingPlan.stops[0]?.id ?? null);
          setStopTimes(Object.fromEntries(onboardingPlan.stops.map((s) => [s.id, s.time])));
        });
        return () => {
          cancelled = true;
        };
      }
    }

    setStops(cleanRouteStops(apiStops));
    setLegs(apiLegs);
    setActiveStopId((current) => current ?? apiStops[0]?.id ?? null);
    setStopTimes(Object.fromEntries(apiStops.map((s) => [s.id, s.time])));
  }, [apiRoute, i18n.language, isGuest, routeEnhancementOptions, trip, trip?.creationState?.routePlanning?.selectedRouteStops, trip?.routePoints, tripLocations?.selected]);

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
    if (!departure?.label?.trim() || stops.length === 0) return null;
    return buildOriginStop(
      departure,
      t("tripWorkspace.route.myLocation")
    );
  }, [departure, stops.length, t]);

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
  const [activeStopId, setActiveStopId] = useState<string | null>(null);
  const [mapsMenuStopId, setMapsMenuStopId] = useState<string | null>(null);
  const [routeMapsMenuOpen, setRouteMapsMenuOpen] = useState(false);
  const [stopTimes, setStopTimes] = useState<Record<string, string>>({});
  const [stopPhotos, setStopPhotos] = useState<Record<string, string>>({});
  const [failedStopImageIds, setFailedStopImageIds] = useState<Set<string>>(() => new Set());
  const [alesyaDismissed, setAlesyaDismissed] = useState(false);
  const [mobileView, setMobileView] = useState<"map" | "list">("list");
  const [menuStop, setMenuStop] = useState<RouteStop | null>(null);
  const [detailStop, setDetailStop] = useState<RouteStop | null>(null);
  const [editTimeStop, setEditTimeStop] = useState<RouteStop | null>(null);
  const [draftTime, setDraftTime] = useState("");
  const [photoStopId, setPhotoStopId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const isMobile = useIsMobile();

  const mapPanelRef = useRef<HTMLElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const href = useCallback(
    (section: string, query?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${query ? `?${query}` : ""}`, locale),
    [locale, tripId]
  );

  const savedBookings = useMemo((): SavedTransportBooking[] => {
    const saved = apiBookings?.saved;
    if (!Array.isArray(saved)) return [];
    return saved.map((raw) => {
      const item = raw as Record<string, unknown>;
      return {
        id: String(item.id),
        offerId: String(item.offerId ?? item.offer_id ?? ""),
        mode: (item.transportMode ?? item.transport_mode ?? item.mode ?? "bus") as SavedTransportBooking["mode"],
        title: String(item.title ?? ""),
        date: String(item.date ?? item.created_at ?? ""),
        status: item.status === "confirmed" ? "confirmed" : "pending",
        amount: String(item.amount ?? ""),
        details: String(item.description ?? item.details ?? ""),
      };
    });
  }, [apiBookings?.saved]);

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

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const dateRange =
        trip?.startDate && trip?.endDate
          ? `${formatDisplayDate(trip.startDate, i18n.language)} – ${formatDisplayDate(trip.endDate, i18n.language)}`
          : undefined;

      await exportTripRoutePlanToPDF(
        {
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
        },
        mapPanelRef.current,
        i18n.language
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const routeMapStops = useMemo(
    () => (originStop ? [originStop, ...stops] : stops),
    [originStop, stops]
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
      const url = buildExternalMapRouteUrl(provider, routeMapStops);
      if (!url) {
        showToast.error(
          t("tripWorkspace.route.openRouteError")
        );
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
      setRouteMapsMenuOpen(false);
    },
    [routeMapStops, t]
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
        router.push(href("booking"));
        break;
      case "accommodation":
      case "requires-user-choice":
        if (openActionUrl()) break;
        router.push(href("booking"));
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

  const applyLegSelection = (mode: RouteLegMode, bookedBookingId?: string) => {
    if (legPickerIndex == null || legPickerIndex < 0) return;
    const leg = displayLegs[legPickerIndex];
    const sourceLeg = legs[legPickerIndex];
    if (!leg || !sourceLeg) return;
    const option = getLegModeOptions(leg).find((o) => o.mode === mode);
    if (!option) return;
    setLegs((prev) =>
      prev.map((item, i) =>
        i === legPickerIndex ? applyLegModeOption(item, option, bookedBookingId) : item
      )
    );
    setLegPickerIndex(null);
    showToast.success(t("tripWorkspace.route.transportUpdated"));
  };

  const openBookingForLeg = () => {
    setLegPickerIndex(null);
    router.push(href("booking"));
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

  const openPhotoPicker = (stopId: string) => {
    setPhotoStopId(stopId);
    photoInputRef.current?.click();
  };

  const handlePhotoSelected = (file: File | undefined) => {
    if (!file || !photoStopId) return;
    if (!file.type.startsWith("image/")) {
      showToast.error(t("tripWorkspace.route.photoInvalid"));
      return;
    }
    const url = URL.createObjectURL(file);
    setStopPhotos((prev) => {
      if (prev[photoStopId]) URL.revokeObjectURL(prev[photoStopId]);
      return { ...prev, [photoStopId]: url };
    });
    setFailedStopImageIds((prev) => {
      if (!prev.has(photoStopId)) return prev;
      const next = new Set(prev);
      next.delete(photoStopId);
      return next;
    });
    showToast.success(t("tripWorkspace.route.photoAdded"));
    setPhotoStopId(null);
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
    if (isGuest) {
      setStops((prev) => prev.filter((s) => s.id !== stop.id));
      showToast.info(
        t("tripWorkspace.route.stopRemoved", { name: stop.name })
      );
      return;
    }

    const catalog = ((tripLocations?.selected ?? []) as Array<{
      id: string;
      name: string;
      coordinates: [number, number];
    }>);
    const selected = ((tripLocations?.selected ?? []) as Array<{ id: string }>).map((s) => s.id);
    const catalogId =
      matchCatalogLocationId(stop, catalog) ??
      selected.find((id) =>
        catalog.some((c) => c.id === id && catalogCleanName(c.name, c.id) === catalogCleanName(stop.name, stop.id))
      ) ??
      null;

    if (!catalogId) {
      showToast.error(t("tripWorkspace.route.removeStopError"));
      return;
    }

    const nextIds = selected.filter((id) => id !== catalogId);
    try {
      await ensureTripOnServer(tripId);
      await saveLocationSelections(tripId, nextIds);
      dispatchItineraryUpdated(tripId);
      await refetch();
      await refetchLocations();
      showToast.info(
        t("tripWorkspace.route.stopRemoved", { name: stop.name })
      );
    } catch {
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
    const booking = "bookedBookingId" in leg ? resolveRouteBooking(leg.bookedBookingId) : undefined;
    const content = (
      <>
        <span className={styles.legIcon} aria-hidden>
          <LegIcon size={15} />
        </span>
        <span className={styles.legMain}>
          <span className={styles.legTitle}>{legModeLabel(leg.mode, t)}</span>
          <span className={styles.legMeta}>
            {leg.duration}
            {leg.distance && leg.distance !== "—" ? ` · ${leg.distance}` : ""}
            {leg.via ? ` · ${t("tripWorkspace.route.via")} ${leg.via}` : ""}
          </span>
        </span>
        {booking && (
          <Badge tone="success" size="sm" className={styles.legBookedBadge}>
            <Ticket size={12} aria-hidden />
            {t("tripWorkspace.route.booked")}
          </Badge>
        )}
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
        className={cn(styles.leg, booking && styles.legBooked)}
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
    const isServiceStop = stop.type === "accommodation" || stop.type === "restaurant";
    const rawPhotoSrc = isServiceStop ? "" : stopPhotos[stop.id] ?? stop.image;
    const photoSrc = failedStopImageIds.has(stop.id) ? "" : rawPhotoSrc;
    const stopNumber = String(index).padStart(2, "0");
    const stopMarker =
      stop.type === "accommodation" ? "H" : stop.type === "restaurant" ? "F" : stopNumber;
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
              alt={stop.name}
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
              <ExternalMapsMenu
                isOpen={mapsMenuStopId === stop.id}
                onToggle={() =>
                  setMapsMenuStopId((current) => (current === stop.id ? null : stop.id))
                }
                onClose={() => setMapsMenuStopId(null)}
                onSelect={(provider) => openStopInExternalMap(stop, provider)}
                t={t}
              />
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
                  <ExternalMapsMenu
                    isOpen={mapsMenuStopId === stop.id}
                    onToggle={() =>
                      setMapsMenuStopId((current) => (current === stop.id ? null : stop.id))
                    }
                    onClose={() => setMapsMenuStopId(null)}
                    onSelect={(provider) => openStopInExternalMap(stop, provider)}
                    t={t}
                  />
                  <span className={styles.stopIndex}>{stopMarker}</span>
                </>
              )}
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
            </div>
          </div>

          <h3 className={styles.stopName}>{stop.name}</h3>
          <p className={styles.stopDescription}>{stop.description}</p>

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
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className={styles.hiddenFile}
        onChange={(e) => {
          handlePhotoSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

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
          {routeMapStops.length > 0 && (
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
            <Map size={16} />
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
              <div className={styles.stopImageFallback}>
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
                  {displayLegs[index] && (() => {
                    const leg = displayLegs[index]!;
                    const booking = resolveRouteBooking(leg.bookedBookingId);
                    return (
                      <>
                        {renderLegBlock(leg, index)}
                        {booking && (
                          <p className={styles.legBookingDetails}>{booking.details}</p>
                        )}
                      </>
                    );
                  })()}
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
            <li>
              <button type="button" onClick={() => openEditTime(menuStop)}>
                {t("tripWorkspace.route.editTime")}
              </button>
            </li>
            {MAP_PROVIDER_OPTIONS.map(({ provider, labelKey }) => (
              <li key={provider}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStopId(menuStop.id);
                    openStopInExternalMap(menuStop, provider);
                    setMenuStop(null);
                  }}
                >
                  <ExternalLink size={14} />
                  {t(labelKey)}
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => openPhotoPicker(menuStop.id)}>
                <ImagePlus size={14} />
                {t("tripWorkspace.route.addPhoto")}
              </button>
            </li>
            <li>
              <button type="button" className={styles.menuDanger} onClick={() => removeStopFromRoute(menuStop)}>
                <Trash2 size={14} />
                {t("tripWorkspace.route.removeStop")}
              </button>
            </li>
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
          detailStop ? (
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
          const rawDetailPhoto = isServiceStop ? "" : stopPhotos[detailStop.id] ?? detailStop.image;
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
        footer={
          <Button variant="outline" onClick={openBookingForLeg}>
            {t("tripWorkspace.route.openBooking")}
          </Button>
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
                const isActive = legs[legPickerIndex]?.mode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    className={cn(styles.transportModeBtn, isActive && styles.transportModeBtnActive)}
                    onClick={() => applyLegSelection(option.mode)}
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

            {(() => {
              const mode = legs[legPickerIndex]?.mode;
              if (!mode) return null;
              const bookings = bookingsForLegMode(mode, savedBookings);
              if (bookings.length === 0) return null;
              return (
                <div className={styles.transportBookings}>
                  <h3>{t("tripWorkspace.route.savedTickets")}</h3>
                  <ul className={styles.transportBookingList}>
                    {bookings.map((booking) => (
                      <li key={booking.id}>
                        <button
                          type="button"
                          className={cn(
                            styles.transportBookingRow,
                            legs[legPickerIndex]?.bookedBookingId === booking.id && styles.transportBookingRowActive
                          )}
                          onClick={() => applyLegSelection(mode, booking.id)}
                        >
                          <Ticket size={14} aria-hidden />
                          <div>
                            <strong>{booking.title}</strong>
                            <span>{booking.details}</span>
                          </div>
                          <Badge tone="success" size="sm">
                            {booking.amount}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
}
