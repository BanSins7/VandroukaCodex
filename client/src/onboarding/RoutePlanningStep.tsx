"use client";

import {
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import {
  GripVertical,
  Navigation,
  X,
  Send,
  Loader2,
  Sparkles,
  Clock,
  Banknote,
  Utensils,
  Bed,
  UtensilsCrossed,
} from "lucide-react";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  apiRoutePlaceToCatalog,
  catalogCleanName,
  catalogCategoryLabel,
  catalogDisplayName,
  fetchCatalogLocationsByIds,
  fetchCatalogSuggestionsForGoal,
  type ApiRoutePlace,
} from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import {
  buildOriginStop,
  ORIGIN_STOP_ID,
} from "@/lib/routeLegRouting";
import {
  buildRoutePlanFromPlaces,
  type RouteEnhancementOptions,
  type RoutePlaceInput,
} from "@/lib/tripLocationRouteSync";
import {
  haversineKmFromDeparture,
  orderPlacesFromDeparture,
} from "@/lib/routeGeo";
import { resolveTravelDateString, tripDurationDays } from "@/lib/tripTravelDates";
import type { RouteLeg, RouteStop as TripMapStop } from "@/types/tripRoute";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import { RoutePlaceModal } from "./RoutePlaceModal";
import type {
  BudgetCurrency,
  BudgetAllocation,
  BudgetMode,
  DepartureLocation,
  TravelDates,
  TripGoal,
  RouteStop,
  RoutePlanningState,
} from "./onboardingTypes";
import styles from "./RoutePlanningStep.module.scss";

const TripRouteMap = dynamic(
  () =>
    import("@/components/trip-workspace/TripRouteMap").then((m) => ({
      default: m.TripRouteMap,
    })),
  { ssr: false },
);

const MINSK_LAT = 53.9006;
const MINSK_LNG = 27.559;

type RouteCommandMode = "append" | "replace" | "remove" | "reorder" | "none";

interface RouteCommand {
  mode: RouteCommandMode;
  placeIds: string[];
}

interface OnboardingRouteAiResponse {
  reply?: string;
  command?: RouteCommand;
  recommendedPlaceIds?: string[];
  servicePlaceIds?: string[];
  places?: ApiRoutePlace[];
}

function catalogServiceKind(place: CatalogLocation): "accommodation" | "restaurant" | null {
  const value = `${place.category} ${place.sourceCategory ?? ""}`.toLowerCase();
  if (/(hotel|hostel|accommodation|lodging|stay|overnight)/.test(value)) return "accommodation";
  if (/(food|restaurant|cafe|meal|lunch|dinner)/.test(value)) return "restaurant";
  return null;
}

function uniquePlaceIds(ids: string[]) {
  const seen = new Set<string>();
  return ids.filter((id) => {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) return false;
    seen.add(trimmed);
    return true;
  });
}

const ROUTE_ID_RE = /\b[a-z0-9]+-[a-z0-9-]+\b/g;
const ROUTE_RELEVANT_RE =
  /(\u043c\u0430\u0440\u0448\u0440\u0443\u0442|\u0442\u0443\u0440|\u043f\u043e\u0435\u0437\u0434|\u043f\u0443\u0442\u0435\u0448\u0435\u0441\u0442\u0432|\u0442\u043e\u0447\u043a|\u043c\u0435\u0441\u0442|\u0437\u0430\u043c\u043e\u043a|\u0434\u0432\u043e\u0440\u0435\u0446|\u043c\u0443\u0437\u0435|\u043f\u0430\u0440\u043a|\u043a\u043e\u0441\u0442\u0435\u043b|\u0446\u0435\u0440\u043a|\u043f\u0440\u0438\u0440\u043e\u0434|\u043e\u0437\u0435\u0440|\u0433\u043e\u0440\u043e\u0434|\u0434\u043e\u0431\u0430\u0432|\u0443\u0431\u0435\u0440|\u0443\u0434\u0430\u043b|\u0437\u0430\u043c\u0435\u043d|\u043f\u0435\u0440\u0435\u0441\u0442\u0430\u0432|\u043f\u043e\u043a\u0430\u0436|\u043f\u043e\u0441\u0435\u0442|route|trip|tour|travel|stop|place|castle|palace|museum|park|church|nature|city|add|remove|delete|replace|reorder|visit)/i;

function getMentionedPlaceIds(text: string, catalogById: Map<string, CatalogLocation>) {
  const lower = text.toLowerCase();
  const byId = text.match(ROUTE_ID_RE) ?? [];
  const byName = [...catalogById.values()].filter((place) => {
    const names = [place.name, place.nameEn]
      .filter(Boolean)
      .map((name) => String(name).toLowerCase());
    return names.some((name) => name.length > 3 && lower.includes(name));
  }).map((place) => place.id);
  return uniquePlaceIds([...byId, ...byName]);
}

function isRoutePlanningRequest(text: string, catalogById: Map<string, CatalogLocation>) {
  return ROUTE_RELEVANT_RE.test(text) || getMentionedPlaceIds(text, catalogById).length > 0;
}

function getBriefRouteAnswer(text: string, locale: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  const fallback = locale === "en" ? "Route updated." : "\u041c\u0430\u0440\u0448\u0440\u0443\u0442 \u043e\u0431\u043d\u043e\u0432\u043b\u0435\u043d.";
  const source = clean || fallback;
  const max = locale === "en" ? 58 : 64;
  if (source.length <= max) return source;
  const cut = source.slice(0, max);
  return `${cut.slice(0, Math.max(0, cut.lastIndexOf(" ")))}...`;
}
interface RoutePlanningStepProps {
  departureLocation: DepartureLocation;
  selectedTripGoal: TripGoal;
  customTripGoal: string;
  travelDates: TravelDates;
  budgetMode: BudgetMode;
  budgetAmount: number;
  budgetCurrency: BudgetCurrency;
  budgetAllocation: BudgetAllocation;
  routePlanning: RoutePlanningState;
  onRoutePlanningChange: (state: RoutePlanningState) => void;
}

function SortableStop({
  stop,
  place,
  locale,
  onRemove,
  onOpenDetails,
}: {
  stop: RouteStop;
  place: CatalogLocation | null;
  locale: string;
  onRemove: () => void;
  onOpenDetails: () => void;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stop.placeId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const name = place ? catalogDisplayName(place, locale) : catalogCleanName(stop.placeId);

  const durationLabel = place?.duration || "";
  const subtitle = durationLabel || "";

  return (
    <div ref={setNodeRef} style={style} className={styles.stopCard}>
      <div
        className={styles.stopBody}
        role="button"
        tabIndex={0}
        onClick={onOpenDetails}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenDetails();
          }
        }}
        aria-label={`${t("onboarding.editStop")}: ${name}`}
      >
        <div className={styles.stopLeft}>
          <span className={styles.stopIndex}>{stop.order + 1}</span>
        </div>
        <div className={styles.stopInfo}>
          <span className={styles.stopName}>{name}</span>
          {subtitle && (
            <span className={styles.stopSubtitle}>{subtitle}</span>
          )}
        </div>
        <div className={styles.stopActions}>
          <button
            type="button"
            className={styles.stopIconBtn}
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label={t("onboarding.reorderStop")}
            title={t("onboarding.reorderStop")}
          >
            <GripVertical size={14} />
          </button>
          <button
            type="button"
            className={styles.stopIconBtn}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label={t("onboarding.removeFromRoute")}
            title={t("onboarding.removeFromRoute")}
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Compact inline service stop row. Rendered in the flat onboarding stop list
 * right after the route attraction it is anchored to. Full-width like the
 * attraction card above it, no number, smaller visual weight, with a lucide
 * Bed (lodging) or UtensilsCrossed (food) icon and the real place name — never
 * a "Lunch near <area>" placeholder. Average check (when known) is shown as
 * secondary grey text. When no service place has been resolved yet (async
 * fetch in flight, network error, or no nearby candidate) a fallback
 * suggestion row is rendered so the user always sees food + lodging cues
 * beneath every tour point — including places just added via Discover.
 */
function ServiceStopRow({
  place,
  kind,
  kindLabel,
  pending,
}: {
  place: { id: string; name: string; priceLabel?: string } | null;
  kind: "lodging" | "food";
  kindLabel: string;
  pending?: boolean;
}) {
  const Icon = kind === "lodging" ? Bed : UtensilsCrossed;
  const rowClass = kind === "lodging" ? styles.serviceRowLodging : styles.serviceRowFood;
  const name = place?.name?.trim() || kindLabel;
  const price = place?.priceLabel;
  return (
    <div
      className={`${styles.serviceRow} ${rowClass} ${pending ? styles.serviceRowPending : ""}`}
      role="listitem"
      aria-label={name}
    >
      <Icon size={14} className={styles.serviceIcon} aria-hidden />
      <span className={styles.serviceName}>{pending ? kindLabel : name}</span>
      {price && !pending ? <span className={styles.servicePrice}>{price}</span> : null}
    </div>
  );
}

function DiscoverCard({
  place,
  locale,
  isInRoute,
  onAddToRoute,
  onOpenDetails,
}: {
  place: CatalogLocation;
  locale: string;
  isInRoute: boolean;
  onAddToRoute: () => void;
  onOpenDetails: () => void;
}) {
  const { t } = useTranslation();
  const name = catalogDisplayName(place, locale);
  const catLabel = catalogCategoryLabel(place);
  const isFoodPlace = place.category === "food";
  const imageSrc = isFoodPlace ? "" : resolveCatalogImageSrc(place);

  const reasonText = useMemo(() => {
    const desc = place.description;
    if (!desc) return "";
    const sentences = desc.split(/[.]/);
    const firstSentence = sentences[0]?.trim() || "";
    const maxLen = 100;
    if (firstSentence.length <= maxLen) return firstSentence;
    return (
      firstSentence.slice(
        0,
        firstSentence.lastIndexOf(" ", maxLen),
      ) + "..."
    );
  }, [place.description]);

  const estimatedTime = place.duration || "";
  const fee =
    place.entryFee != null && place.entryFee > 0
      ? `${place.entryFee} BYN`
      : place.price && place.price !== "Уточнять"
        ? place.price
        : null;

  return (
    <div
      className={styles.discoverCard}
      role="button"
      tabIndex={0}
      onClick={onOpenDetails}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenDetails();
        }
      }}
      aria-label={`${t("onboarding.openDetails", "Open details")}: ${name}`}
    >
      <div
        className={styles.discoverImgWrap}
        aria-hidden="true"
      >
        {isFoodPlace ? (
          <div className={styles.discoverFoodFallback}>
            <Utensils size={24} aria-hidden />
          </div>
        ) : imageSrc ? (
          <img
            src={imageSrc}
            alt={name}
            className={styles.discoverImage}
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display =
                "none";
            }}
          />
        ) : (
          <div className={styles.discoverImageFallback} />
        )}
        <span className={styles.discoverCategory}>
          {catLabel}
        </span>
      </div>
      <div className={styles.discoverBody}>
        <span className={styles.discoverTitle}>{name}</span>
        {reasonText && (
          <p className={styles.discoverReason}>{reasonText}</p>
        )}
        <div className={styles.discoverMeta}>
          {estimatedTime && (
            <span className={styles.discoverMetaItem}>
              <Clock size={11} /> {estimatedTime}
            </span>
          )}
          {fee && (
            <span className={styles.discoverMetaItem}>
              <Banknote size={11} /> {fee}
            </span>
          )}
        </div>
        <button
          type="button"
          className={styles.discoverAddBtn}
          disabled={isInRoute}
          onClick={(e) => {
            e.stopPropagation();
            if (!isInRoute) onAddToRoute();
          }}
        >
          {isInRoute
            ? t("onboarding.alreadyInRoute")
            : t("onboarding.addToRoute")}
        </button>
      </div>
    </div>
  );
}

export function RoutePlanningStep({
  departureLocation,
  selectedTripGoal,
  customTripGoal,
  travelDates,
  budgetMode,
  budgetAmount,
  budgetCurrency,
  budgetAllocation,
  routePlanning,
  onRoutePlanningChange,
}: RoutePlanningStepProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const [alesyaInput, setAlesyaInput] = useState("");
  const [alesyaLoading, setAlesyaLoading] = useState(false);
  const [alesyaStatus, setAlesyaStatus] = useState("");
  const [activeMapStopId, setActiveMapStopId] = useState<string | null>(null);
  const [initialRouteLoading, setInitialRouteLoading] = useState(
    () => routePlanning.selectedRouteStops.length === 0,
  );
  const [loadingStep, setLoadingStep] = useState(0);

  const statusTimerRef = useRef<number | null>(null);

  const [catalogById, setCatalogById] = useState<Map<string, CatalogLocation>>(
    () => new Map(),
  );

  const routeStops = routePlanning.selectedRouteStops;
  const routePlaceIds = useMemo(
    () => routeStops.map((s) => s.placeId),
    [routeStops],
  );
  const showRouteLoading = initialRouteLoading && routeStops.length === 0;
  const loadingSteps = useMemo(
    () => [
      t("onboarding.routeLoading.building", "Alesya is building your route"),
      t("onboarding.routeLoading.selectingPlaces", "Selecting verified places"),
      t("onboarding.routeLoading.addingStaysFood", "Adding stays and food stops"),
      t("onboarding.routeLoading.checkingBudget", "Checking budget"),
      t("onboarding.routeLoading.preparingMap", "Preparing map points"),
    ],
    [t],
  );

  const mergeCatalogPlaces = useCallback((places: CatalogLocation[]) => {
    if (places.length === 0) return;
    setCatalogById((current) => {
      const next = new Map(current);
      for (const place of places) {
        next.set(place.id, place);
      }
      return next;
    });
  }, []);

  const mergeApiPlaces = useCallback((places: ApiRoutePlace[] = []) => {
    mergeCatalogPlaces(places.map(apiRoutePlaceToCatalog));
  }, [mergeCatalogPlaces]);

  useEffect(() => {
    const missing = routePlaceIds.filter((id) => !catalogById.has(id));
    const recommendedMissing = routePlanning.recommendedPlaceIds.filter(
      (id) => !catalogById.has(id),
    );
    const serviceMissing = (routePlanning.servicePlaceIds ?? []).filter((id) => !catalogById.has(id));
    const ids = uniquePlaceIds([...missing, ...recommendedMissing, ...serviceMissing]);
    if (ids.length === 0) return;

    let cancelled = false;
    void fetchCatalogLocationsByIds(ids).then((places) => {
      if (!cancelled) mergeCatalogPlaces(places);
    });

    return () => {
      cancelled = true;
    };
  }, [catalogById, mergeCatalogPlaces, routePlaceIds, routePlanning.recommendedPlaceIds, routePlanning.servicePlaceIds]);

  const recommendedPlaces = useMemo(() => {
    const departure = {
      lat: departureLocation.lat ?? MINSK_LAT,
      lng: departureLocation.lng ?? MINSK_LNG,
    };
    return routePlanning.recommendedPlaceIds
      .map((id) => catalogById.get(id))
      .filter((place): place is CatalogLocation => place != null)
      .sort(
        (a, b) =>
          haversineKmFromDeparture(departure, a.coordinates) -
          haversineKmFromDeparture(departure, b.coordinates),
      )
      .slice(0, 4);
  }, [
    catalogById,
    departureLocation.lat,
    departureLocation.lng,
    routePlanning.recommendedPlaceIds,
  ]);

  const routePlaces = useMemo(() => {
    return uniquePlaceIds([...routePlaceIds, ...(routePlanning.servicePlaceIds ?? [])])
      .map((id) => catalogById.get(id))
      .filter((place): place is CatalogLocation => place != null);
  }, [catalogById, routePlaceIds, routePlanning.servicePlaceIds]);

  // Persist route-point essentials in onboarding state. Transport step must
  // not lose all coordinates when catalog refetch fails or backend is offline.
  useEffect(() => {
    let changed = false;
    const hydrated = routeStops.map((stop) => {
      const place = catalogById.get(stop.placeId);
      if (!place) return stop;
      const title = catalogDisplayName(place, locale);
      const coordinates = place.coordinates;
      const sameCoordinates = stop.coordinates?.[0] === coordinates[0]
        && stop.coordinates?.[1] === coordinates[1];
      if (
        stop.title === title
        && sameCoordinates
        && stop.city === place.city
        && stop.duration === place.duration
      ) return stop;
      changed = true;
      return {
        ...stop,
        title,
        coordinates,
        city: place.city,
        duration: place.duration,
      };
    });
    if (!changed) return;
    onRoutePlanningChange({ ...routePlanning, selectedRouteStops: hydrated });
  }, [catalogById, locale, onRoutePlanningChange, routePlanning, routeStops]);

  const startDate = resolveTravelDateString(travelDates.departureDate ?? travelDates.startDate);
  const endDate = resolveTravelDateString(travelDates.returnDate ?? travelDates.endDate);
  const tripDays = tripDurationDays(startDate, endDate);
  const routeEnhancementOptions = useMemo<RouteEnhancementOptions>(
    () => ({
      tripDays,
      travelerCount: 1,
      budgetAmount,
      budgetCurrency,
      budgetAllocation,
      budgetMode,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    }),
    [budgetAllocation, budgetAmount, budgetCurrency, budgetMode, endDate, startDate, tripDays],
  );

  const originStop = useMemo(() => {
    if (!departureLocation.label?.trim()) return null;
    return buildOriginStop(
      departureLocation,
      t("tripWorkspace.route.myLocation", "МОЕ МЕСТОПОЛОЖЕНИЕ"),
    );
  }, [departureLocation, t]);

  // ── Real service stops (lodging via OSM Overpass + food from catalog
  // `food` category). Fetched once per change of effective route attraction
  // set: exactly ONE lodging + ONE food stop is attached per attraction.
  // The result drives `tripMapPlan` so the map and the stop list show actual
  // place names instead of "Lunch near <area>" / "Accommodation near <area>".
  const [serviceStopInputs, setServiceStopInputs] = useState<
    import("@/lib/routeServicePlaces").ServiceStopPlaceInput[]
  >([]);
  // Reserved for a future skeleton/loading state on service rows. Currently
  // `pending` is derived per-row from the absence of a resolved input, but
  // this flag is kept in sync so consumers can render a global spinner.
  const [, setServiceStopsLoading] = useState(false);
  const lastServiceStopsKeyRef = useRef<string>("");

  useEffect(() => {
    // Only resolve when real attraction pools exist. `routeRoutePlaces`
    // excludes any prior service entries (routePlaceIds are attractions only).
    const attractionCandidates = routePlaces.filter(
      (place) => catalogServiceKind(place) == null,
    );
    if (attractionCandidates.length === 0) {
      lastServiceStopsKeyRef.current = "";
      setServiceStopInputs([]);
      setServiceStopsLoading(false);
      return;
    }

    const key = attractionCandidates
      .map((p) => `${p.id}@${p.coordinates[0]},${p.coordinates[1]}`)
      .join("|");
    if (key === lastServiceStopsKeyRef.current) return;
    lastServiceStopsKeyRef.current = key;
    setServiceStopsLoading(true);

    let cancelled = false;
    void (async () => {
      try {
        const { resolveServiceStopsForRoute } = await import("@/lib/routeServicePlaces");
        const anchors = attractionCandidates.map((p) => ({
          id: p.id,
          name: catalogDisplayName(p, locale),
          coordinates: p.coordinates,
        }));
        const result = await resolveServiceStopsForRoute(anchors, locale);
        if (cancelled) return;
        setServiceStopInputs(result.inputs);
        setServiceStopsLoading(false);
      } catch (err) {
        console.warn("[routePlanning] resolveServiceStopsForRoute failed:", err);
        if (!cancelled) {
          setServiceStopInputs([]);
          setServiceStopsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [routePlaces, locale]);

  const tripMapPlan = useMemo(() => {
    const places: RoutePlaceInput[] = routePlaces.map((place) => ({
      id: place.id,
      name: catalogDisplayName(place, locale),
      description: place.description,
      coordinates: place.coordinates,
      image: resolveCatalogImageSrc(place),
      city: place.city,
      region: place.region,
      type: catalogServiceKind(place) ?? "attraction",
    }));
    // Append the real-per-attraction service-stop inputs (lodging + food).
    // `buildRoutePlanFromPlaces` attaches each one to the day of its anchor
    // attraction via `anchorId`, so we never insert the legacy placeholder
    // service stops alongside them.
    places.push(...serviceStopInputs);
    return buildRoutePlanFromPlaces(places, tripDays, routeEnhancementOptions);
  }, [locale, routeEnhancementOptions, routePlaces, serviceStopInputs, tripDays]);

  // Compact per-attraction service stops for the onboarding route list —
  // one food + one lodging each, with real names. Mirrors the data shown on
  // the map; projected into the SortableStop cards as compact chips below
  // the main numbered attraction entry.
  const serviceStopsByAttraction = useMemo(() => {
    const map = new Map<string, {
      id: string;
      name: string;
      kind: "lodging" | "food";
      priceLabel?: string;
    }[]>();
    for (const input of serviceStopInputs) {
      if (!input.anchorId) continue;
      const arr = map.get(input.anchorId) ?? [];
      arr.push({
        id: input.id,
        name: input.name,
        kind: input.kind,
        priceLabel: input.priceLabel,
      });
      map.set(input.anchorId, arr);
    }
    return map;
  }, [serviceStopInputs]);

  const tripMapStops = useMemo((): TripMapStop[] => tripMapPlan.stops, [tripMapPlan.stops]);

  const mapStops = useMemo(() => {
    if (tripMapStops.length === 0) {
      return originStop ? [originStop] : [];
    }
    return originStop ? [originStop, ...tripMapStops] : tripMapStops;
  }, [originStop, tripMapStops]);

  const mapLegs = useMemo((): RouteLeg[] => {
    if (!originStop || !tripMapStops[0]) return tripMapPlan.legs;
    return [
      {
        id: `leg-${originStop.id}-${tripMapStops[0].id}`,
        fromStopId: originStop.id,
        toStopId: tripMapStops[0].id,
        mode: "drive",
        duration: "-",
        distance: "-",
      },
      ...tripMapPlan.legs,
    ];
  }, [originStop, tripMapPlan.legs, tripMapStops]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current != null) {
        window.clearInterval(statusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showRouteLoading) return;
    setLoadingStep(0);
    const timer = window.setInterval(() => {
      setLoadingStep((current) => (current + 1) % loadingSteps.length);
    }, 1300);
    return () => window.clearInterval(timer);
  }, [loadingSteps.length, showRouteLoading]);

  useEffect(() => {
    if (routeStops.length > 0) {
      setInitialRouteLoading(false);
      return;
    }

    let cancelled = false;

    function applyGeneratedRoute(
      nextRoutePlaceIds: string[],
      recommendedPlaceIds: string[],
      servicePlaceIds: string[],
      apiPlaces: ApiRoutePlace[] = [],
    ) {
      if (cancelled || nextRoutePlaceIds.length === 0) return;
      mergeApiPlaces(apiPlaces);
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: nextRoutePlaceIds.map((placeId, order) => ({
          placeId,
          order,
        })),
        servicePlaceIds: uniquePlaceIds(servicePlaceIds),
        recommendedPlaceIds: uniquePlaceIds(recommendedPlaceIds),
      });
    }

    async function loadInitialRouteFromRag() {
      setInitialRouteLoading(true);
      setLoadingStep(0);
      try {
        const res = await fetch("/api/ai/onboarding-route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "suggest",
            message: "\u041f\u043e\u0434\u0431\u0435\u0440\u0438 \u0441\u0442\u0430\u0440\u0442\u043e\u0432\u044b\u0435 \u0442\u043e\u0447\u043a\u0438 \u043c\u0430\u0440\u0448\u0440\u0443\u0442\u0430 \u0434\u043b\u044f \u043e\u043d\u0431\u043e\u0440\u0434\u0438\u043d\u0433\u0430.",
            currentRouteIds: [],
            context: {
              tripGoal: selectedTripGoal,
              customTripGoal: customTripGoal.trim(),
              departureCity: departureLocation.city || "Minsk",
              departureLat: departureLocation.lat,
              departureLng: departureLocation.lng,
              dateRange: `${travelDates.departureDate ?? ""} - ${travelDates.returnDate ?? ""}`,
              language: i18n.language,
              budgetMode,
              budgetAmount,
              budgetCurrency,
              budgetAllocation,
            },
          }),
        });
        if (cancelled) return;

        if (res.ok) {
          const data = (await res.json()) as OnboardingRouteAiResponse;
          const nextRoutePlaceIds = uniquePlaceIds(data.command?.placeIds ?? []);
          if (data.command?.mode === "replace" && nextRoutePlaceIds.length > 0) {
            applyGeneratedRoute(
              nextRoutePlaceIds,
              uniquePlaceIds(data.recommendedPlaceIds ?? []),
              uniquePlaceIds(data.servicePlaceIds ?? []),
              data.places ?? [],
            );
            return;
          }
        }

        const suggestions = await fetchCatalogSuggestionsForGoal(
          selectedTripGoal,
          10,
          {
            lat: departureLocation.lat,
            lng: departureLocation.lng,
          },
        );
        if (cancelled || suggestions.length === 0) return;
        mergeCatalogPlaces(suggestions);
        const { route, recommended } = orderPlacesFromDeparture(
          suggestions,
          {
            lat: departureLocation.lat,
            lng: departureLocation.lng,
          },
          Math.min(6, suggestions.length),
        );
        applyGeneratedRoute(
          route.map((place) => place.id),
          recommended.slice(0, 4).map((place) => place.id),
          [],
        );
      } catch {
        const suggestions = await fetchCatalogSuggestionsForGoal(
          selectedTripGoal,
          10,
          {
            lat: departureLocation.lat,
            lng: departureLocation.lng,
          },
        );
        if (cancelled || suggestions.length === 0) return;
        mergeCatalogPlaces(suggestions);
        const { route, recommended } = orderPlacesFromDeparture(
          suggestions,
          {
            lat: departureLocation.lat,
            lng: departureLocation.lng,
          },
          Math.min(6, suggestions.length),
        );
        applyGeneratedRoute(
          route.map((place) => place.id),
          recommended.slice(0, 4).map((place) => place.id),
          [],
        );
      } finally {
        if (!cancelled) setInitialRouteLoading(false);
      }
    }

    void loadInitialRouteFromRag();

    return () => {
      cancelled = true;
    };
  }, [
    budgetAmount,
    budgetAllocation,
    budgetCurrency,
    budgetMode,
    customTripGoal,
    departureLocation.city,
    departureLocation.lat,
    departureLocation.lng,
    i18n.language,
    mergeApiPlaces,
    mergeCatalogPlaces,
    onRoutePlanningChange,
    routePlanning,
    routeStops.length,
    selectedTripGoal,
    travelDates.departureDate,
    travelDates.startDate,
    travelDates.returnDate,
    travelDates.endDate,
  ]);

  const handleLocate = useCallback(() => {
    setActiveMapStopId(originStop?.id ?? ORIGIN_STOP_ID);
  }, [originStop]);

  const addToRoute = useCallback(
    (placeId: string) => {
      if (routePlaceIds.includes(placeId)) return;
      const newStops = [
        ...routeStops,
        { placeId, order: routeStops.length },
      ];
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: newStops,
      });
    },
    [
      routeStops,
      routePlaceIds,
      routePlanning,
      onRoutePlanningChange,
    ],
  );

  const removeFromRoute = useCallback(
    (placeId: string) => {
      const newStops = routeStops
        .filter((s) => s.placeId !== placeId)
        .map((s, i) => ({ ...s, order: i }));
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: newStops,
      });
    },
    [routeStops, routePlanning, onRoutePlanningChange],
  );

  const reorderStops = useCallback(
    (oldIndex: number, newIndex: number) => {
      const reordered = arrayMove(
        routeStops,
        oldIndex,
        newIndex,
      ).map((s, i) => ({ ...s, order: i }));
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: reordered,
      });
    },
    [routeStops, routePlanning, onRoutePlanningChange],
  );

  const applyAlesyaRouteCommand = useCallback(
    (command: RouteCommand, userText: string, recommendedPlaceIds: string[] = [], availableServiceIds: string[] = []) => {
      const currentServiceIds = routePlanning.servicePlaceIds ?? [];
      const currentIds = [...routeStops.map((stop) => stop.placeId), ...currentServiceIds];
      const serviceIds = new Set([...currentServiceIds, ...availableServiceIds]);
      let nextIds = [...currentIds];

      if (command.mode === "append") {
        nextIds = uniquePlaceIds([
          ...currentIds,
          ...command.placeIds,
        ]);
      } else if (command.mode === "replace") {
        nextIds = command.placeIds;
      } else if (command.mode === "remove") {
        const toRemove = new Set(command.placeIds);
        nextIds = currentIds.filter((id) => !toRemove.has(id));
      } else if (command.mode === "reorder") {
        const requested = command.placeIds.filter((id) =>
          currentIds.includes(id),
        );
        nextIds = uniquePlaceIds([
          ...requested,
          ...currentIds.filter((id) => !requested.includes(id)),
        ]);
      }

      const changed =
        nextIds.length !== currentIds.length ||
        nextIds.some((id, idx) => id !== currentIds[idx]);

      if (!changed) return "";

      onRoutePlanningChange({
        ...routePlanning,
        lastAlesyaQuery: userText,
        recommendedPlaceIds: recommendedPlaceIds.length
          ? uniquePlaceIds(recommendedPlaceIds)
          : routePlanning.recommendedPlaceIds,
        selectedRouteStops: nextIds.filter((id) => !serviceIds.has(id)).map((placeId, order) => ({
          placeId,
          order,
        })),
        servicePlaceIds: nextIds.filter((id) => serviceIds.has(id)),
      });

      if (command.mode === "remove") {
        return locale === "en"
          ? "Removed matching stops from the route."
          : "\u0423\u0431\u0440\u0430\u043b\u0430 \u043f\u043e\u0434\u0445\u043e\u0434\u044f\u0449\u0438\u0435 \u0442\u043e\u0447\u043a\u0438 \u0438\u0437 \u043c\u0430\u0440\u0448\u0440\u0443\u0442\u0430.";
      }

      if (command.mode === "replace") {
        return locale === "en"
          ? "Rebuilt the route from matching database places."
          : "\u041f\u0435\u0440\u0435\u0441\u043e\u0431\u0440\u0430\u043b\u0430 \u043c\u0430\u0440\u0448\u0440\u0443\u0442 \u0438\u0437 \u043f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043d\u044b\u0445 \u0442\u043e\u0447\u0435\u043a.";
      }

      if (command.mode === "reorder") {
        return locale === "en"
          ? "Updated the stop order."
          : "\u041e\u0431\u043d\u043e\u0432\u0438\u043b\u0430 \u043f\u043e\u0440\u044f\u0434\u043e\u043a \u0442\u043e\u0447\u0435\u043a.";
      }

      return locale === "en"
        ? "Added matching places from the database."
        : "\u0414\u043e\u0431\u0430\u0432\u0438\u043b\u0430 \u043f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043d\u044b\u0435 \u0442\u043e\u0447\u043a\u0438 \u0438\u0437 \u043a\u0430\u0442\u0430\u043b\u043e\u0433\u0430.";
    },
    [locale, onRoutePlanningChange, routePlanning, routeStops],
  );

  const openDetails = useCallback(
    (placeId: string) => {
      onRoutePlanningChange({
        ...routePlanning,
        selectedPlaceModalId: placeId,
      });
    },
    [routePlanning, onRoutePlanningChange],
  );

  const closeModal = useCallback(() => {
    onRoutePlanningChange({
      ...routePlanning,
      selectedPlaceModalId: null,
    });
  }, [routePlanning, onRoutePlanningChange]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = routeStops.findIndex(
        (s) => s.placeId === active.id,
      );
      const newIndex = routeStops.findIndex(
        (s) => s.placeId === over.id,
      );
      if (oldIndex !== -1 && newIndex !== -1) {
        reorderStops(oldIndex, newIndex);
      }
    },
    [routeStops, reorderStops],
  );

  const handleAlesyaSend = useCallback(async () => {
    const text = alesyaInput.trim();
    if (!text || alesyaLoading) return;

    if (statusTimerRef.current != null) {
      window.clearInterval(statusTimerRef.current);
      statusTimerRef.current = null;
    }

    setAlesyaInput("");

    if (!isRoutePlanningRequest(text, catalogById)) {
      const rejected =
        locale === "en"
          ? "I only change trip stops here."
          : "\u0417\u0434\u0435\u0441\u044c \u044f \u043c\u0435\u043d\u044f\u044e \u0442\u043e\u043b\u044c\u043a\u043e \u0442\u043e\u0447\u043a\u0438 \u043c\u0430\u0440\u0448\u0440\u0443\u0442\u0430.";
      setAlesyaStatus("");
      for (let i = 1; i <= rejected.length; i += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 18));
        setAlesyaStatus(rejected.slice(0, i));
      }
      return;
    }

    setAlesyaStatus(text);
    setAlesyaLoading(true);

    try {
      const res = await fetch("/api/ai/onboarding-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "command",
          message: text,
          currentRouteIds: [...routePlaceIds, ...(routePlanning.servicePlaceIds ?? [])],
          recommendedPlaceIds: routePlanning.recommendedPlaceIds,
          context: {
            tripGoal: selectedTripGoal,
            customTripGoal: customTripGoal.trim(),
            departureCity:
              departureLocation.city || "Minsk",
            departureLat: departureLocation.lat,
            departureLng: departureLocation.lng,
            dateRange: `${travelDates.departureDate ?? ""} - ${travelDates.returnDate ?? ""}`,
            language: i18n.language,
            budgetMode,
            budgetAmount,
            budgetCurrency,
            budgetAllocation,
          },
        }),
      });

      if (!res.ok) throw new Error("API error");

      const data = (await res.json()) as OnboardingRouteAiResponse;
      mergeApiPlaces(data.places ?? []);
      const command = data.command ?? { mode: "none", placeIds: [] };
      const actionNote = applyAlesyaRouteCommand(
        command,
        text,
        data.recommendedPlaceIds ?? [],
        data.servicePlaceIds ?? [],
      );
      const finalText = [data.reply, actionNote]
        .filter(Boolean)
        .join("\n\n");

      const brief = getBriefRouteAnswer(finalText.replace(/\s+/g, " "), locale);

      setAlesyaStatus("");
      for (let i = 1; i <= brief.length; i += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 18));
        setAlesyaStatus(brief.slice(0, i));
      }
    } catch {
      const errorText = getBriefRouteAnswer(t("onboarding.alesyaError"), locale);
      setAlesyaStatus("");
      for (let i = 1; i <= errorText.length; i += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 18));
        setAlesyaStatus(errorText.slice(0, i));
      }
    } finally {
      setAlesyaLoading(false);
    }
  }, [
    alesyaInput,
    alesyaLoading,
    routePlaceIds,
    routePlanning.recommendedPlaceIds,
    routePlanning.servicePlaceIds,
    selectedTripGoal,
    customTripGoal,
    budgetAllocation,
    budgetAmount,
    budgetCurrency,
    budgetMode,
    departureLocation,
    travelDates,
    i18n.language,
    t,
    locale,
    catalogById,
    mergeApiPlaces,
    applyAlesyaRouteCommand,
  ]);

  const alesyaPlaceholder = t(
    "onboarding.alesyaRoutePlaceholder",
    { city: departureLocation.city || "Brest" },
  );

  return (
    <div className={styles.root}>
      <div className={styles.mapSide}>
        {mapStops.length > 0 ? (
          <TripRouteMap
            stops={mapStops}
            legs={mapLegs}
            activeStopId={activeMapStopId}
            onStopSelect={(stopId) => setActiveMapStopId(stopId || null)}
            onStopDetails={openDetails}
          />
        ) : (
          <div className={styles.mapContainer} />
        )}

        <div className={styles.mapControls}>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleLocate}
                aria-label={t("map.locate")}
          >
            <Navigation size={14} />
          </button>
        </div>

        {showRouteLoading && (
          <div className={styles.routeLoadingOverlay} role="status" aria-live="polite">
            <div className={styles.routeLoadingMap} aria-hidden>
              <svg
                className={styles.routeLoadingSvg}
                viewBox="0 0 240 92"
                fill="none"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="routeLoadingStroke" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="var(--c-brand)" />
                    <stop offset="0.5" stopColor="#5f86a3" />
                    <stop offset="1" stopColor="#6f72b8" />
                  </linearGradient>
                </defs>
                <path
                  className={styles.routeLoadingPath}
                  d="M22 70 C 70 22, 120 50, 218 26"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle className={`${styles.routeLoadingDot} ${styles.routeLoadingDotA}`} cx="22" cy="70" r="7" />
                <circle className={`${styles.routeLoadingDot} ${styles.routeLoadingDotB}`} cx="120" cy="48" r="7" />
                <circle className={`${styles.routeLoadingDot} ${styles.routeLoadingDotC}`} cx="218" cy="26" r="7" />
              </svg>
            </div>
            <div className={styles.routeLoadingText}>
              <span>{loadingSteps[loadingStep] ?? loadingSteps[0]}</span>
              <div className={styles.routeLoadingDots} aria-hidden>
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className={styles.routeLoadingCards} aria-hidden>
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
      </div>

      <div className={styles.panelSide}>
        <div className={styles.panelScroll}>
          <div className={styles.panelHeader}>
            <h1 className={styles.panelTitle}>
              {t("onboarding.planYourRoute")}
            </h1>
            <p className={styles.panelSubtitle}>
              {t("onboarding.planYourRouteSubtitle")}
            </p>
          </div>

          <div className={styles.routeSection}>
            {departureLocation.label?.trim() && (
              <div className={styles.departureCard}>
                <span className={styles.departureLabel}>
                  {t("onboarding.startingPoint")}
                </span>
                <span className={styles.departureName}>
                  {departureLocation.label}
                </span>
              </div>
            )}
            <div className={styles.routeHeader}>
              <span className={styles.sectionLabel}>{t("onboarding.currentRouteStops", "Current route stops")}</span>
              <span className={styles.routeCount}>{routeStops.length}</span>
            </div>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={routeStops.map((s) => s.placeId)}
                strategy={verticalListSortingStrategy}
              >
                <div className={styles.stopsList}>
                  {routeStops.length ? (
                    <>
                      {(() => {
                        const rows: ReactNode[] = [];
                        // Per-attraction fallback labels. Shown when the
                        // resolver is still loading OR no candidate was
                        // found near this anchor, so the user always sees food
                        // + lodging cues under every tour point — including
                        // freshly-added Discover places.
                        const foodKindLabel = locale === "en"
                          ? "Suggest where to eat"
                          : "Подобрать, где поесть";
                        const lodgingKindLabel = locale === "en"
                          ? "Suggest where to stay"
                          : "Подобрать, где переночевать";
                        routeStops.forEach((stop) => {
                          const place = catalogById.get(stop.placeId) ?? null;
                          rows.push(
                            <SortableStop
                              key={stop.placeId}
                              stop={stop}
                              place={place}
                              locale={locale}
                              onRemove={() =>
                                removeFromRoute(stop.placeId)
                              }
                              onOpenDetails={() =>
                                openDetails(stop.placeId)
                              }
                            />,
                          );
                          // Inline service stops (1 lodging + 1 food per
                          // route attraction) — flat in the same list, no
                          // number, compact. Mirrors the map hierarchy.
                          const services =
                            serviceStopsByAttraction.get(stop.placeId) ?? [];
                          let lodging: { id: string; name: string; priceLabel?: string } | null = null;
                          let food: { id: string; name: string; priceLabel?: string } | null = null;
                          for (const svc of services) {
                            if (svc.kind === "lodging" && !lodging) lodging = svc;
                            else if (svc.kind === "food" && !food) food = svc;
                          }
                          // Fallback "suggestion" rows when no real place
                          // resolved yet (or fetch still in flight). Always
                          // exactly one row per kind per attraction.
                          rows.push(
                            <ServiceStopRow
                              key={`svc-food-${stop.placeId}`}
                              place={food}
                              kind="food"
                              kindLabel={foodKindLabel}
                              pending={!food}
                            />,
                          );
                          rows.push(
                            <ServiceStopRow
                              key={`svc-lodging-${stop.placeId}`}
                              place={lodging}
                              kind="lodging"
                              kindLabel={lodgingKindLabel}
                              pending={!lodging}
                            />,
                          );
                        });
                        return rows;
                      })()}
                    </>
                  ) : showRouteLoading ? (
                    <div className={styles.routeSkeletonList} aria-hidden>
                      {Array.from({ length: 4 }).map((_, index) => (
                        <div key={index} className={styles.routeSkeletonCard}>
                          <span />
                          <div>
                            <i />
                            <i />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className={styles.emptyStops}>
                      <Sparkles size={24} aria-hidden />
                      <strong>{t("onboarding.routeEmptyTitle", "No route stops yet")}</strong>
                      <span>{t("onboarding.routeEmptyHint", "Ask Alesya or add places from recommendations.")}</span>
                    </div>
                  )}
                </div>
              </SortableContext>
            </DndContext>
          </div>

          {recommendedPlaces.length > 0 && (
            <div className={styles.discoverSection}>
              <div className={styles.discoverHeader}>
                <div className={styles.discoverHeaderLeft}>
                  <span className={styles.discoverLabel}>
                    {t(
                      "onboarding.discoverPlaces",
                    )}
                  </span>
                  <span className={styles.discoverTag}>
                    <Sparkles size={12} />{" "}
                    {t("onboarding.alesyaPicks")}
                  </span>
                </div>
              </div>
              <div className={styles.discoverGrid}>
                {recommendedPlaces.map((place) => (
                  <DiscoverCard
                    key={place.id}
                    place={place}
                    locale={locale}
                    isInRoute={routePlaceIds.includes(place.id)}
                    onAddToRoute={() => addToRoute(place.id)}
                    onOpenDetails={() => openDetails(place.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className={styles.alesyaBar}>
          <div className={styles.alesyaInputRow}>
            <Sparkles
              size={17}
              className={styles.alesyaInputIcon}
              aria-hidden="true"
            />
            <input
              type="text"
              className={`${styles.alesyaInput} ${alesyaLoading ? styles.alesyaInputLoading : ""}`}
              placeholder={alesyaStatus || alesyaPlaceholder}
              value={alesyaInput}
              onChange={(e) =>
                setAlesyaInput(e.target.value)
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleAlesyaSend();
                }
              }}
              disabled={alesyaLoading}
            />
            <button
              type="button"
              className={styles.alesyaSendBtn}
              onClick={handleAlesyaSend}
              disabled={
                alesyaLoading || !alesyaInput.trim()
              }
              aria-label={t("onboarding.alesyaSend")}
            >
              {alesyaLoading ? (
                <Loader2
                  size={18}
                  className={styles.spin}
                />
              ) : (
                <Send size={18} />
              )}
            </button>
          </div>
        </div>
      </div>

      {routePlanning.selectedPlaceModalId && (
        <RoutePlaceModal
          placeId={routePlanning.selectedPlaceModalId}
          initialPlace={catalogById.get(routePlanning.selectedPlaceModalId) ?? null}
          departure={departureLocation}
          isInRoute={routePlaceIds.includes(
            routePlanning.selectedPlaceModalId,
          )}
          onAddToRoute={addToRoute}
          onRemoveFromRoute={removeFromRoute}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
