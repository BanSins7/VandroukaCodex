"use client";

import {
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from "react";
import { useTranslation } from "react-i18next";
import {
  GripVertical,
  Plus,
  Minus,
  Navigation,
  X,
  Send,
  Loader2,
  Sparkles,
  Clock,
  Banknote,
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
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import { RoutePlaceModal } from "./RoutePlaceModal";
import type {
  BudgetCurrency,
  BudgetMode,
  DepartureLocation,
  TravelDates,
  TripGoal,
  RouteStop,
  RoutePlanningState,
} from "./onboardingTypes";
import styles from "./RoutePlanningStep.module.scss";

const LEAFLET_CSS_HREF =
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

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
  places?: ApiRoutePlace[];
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
  routePlanning: RoutePlanningState;
  onRoutePlanningChange: (state: RoutePlanningState) => void;
}

function SortableStop({
  stop,
  place,
  locale,
  isFirst,
  onRemove,
  onOpenDetails,
}: {
  stop: RouteStop;
  place: CatalogLocation | null;
  locale: string;
  isFirst: boolean;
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
  const subtitle = isFirst
    ? t("onboarding.startingPoint")
    : durationLabel || "";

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
  const imageSrc = resolveCatalogImageSrc(place);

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
        {imageSrc ? (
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
  routePlanning,
  onRoutePlanningChange,
}: RoutePlanningStepProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const [alesyaInput, setAlesyaInput] = useState("");
  const [alesyaLoading, setAlesyaLoading] = useState(false);
  const [alesyaStatus, setAlesyaStatus] = useState("");

  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<unknown>(null);
  const markersRef = useRef<unknown[]>([]);
  const statusTimerRef = useRef<number | null>(null);

  const [catalogById, setCatalogById] = useState<Map<string, CatalogLocation>>(
    () => new Map(),
  );

  const routeStops = routePlanning.selectedRouteStops;
  const routePlaceIds = useMemo(
    () => routeStops.map((s) => s.placeId),
    [routeStops],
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
    const ids = uniquePlaceIds([...missing, ...recommendedMissing]);
    if (ids.length === 0) return;

    let cancelled = false;
    void fetchCatalogLocationsByIds(ids).then((places) => {
      if (!cancelled) mergeCatalogPlaces(places);
    });

    return () => {
      cancelled = true;
    };
  }, [catalogById, mergeCatalogPlaces, routePlaceIds, routePlanning.recommendedPlaceIds]);

  const recommendedPlaces = useMemo(() => {
    return routePlanning.recommendedPlaceIds
      .map((id) => catalogById.get(id))
      .filter((place): place is CatalogLocation => place != null)
      .slice(0, 4);
  }, [catalogById, routePlanning.recommendedPlaceIds]);

  const routePlaces = useMemo(() => {
    return routePlaceIds
      .map((id) => catalogById.get(id))
      .filter((place): place is CatalogLocation => place != null);
  }, [catalogById, routePlaceIds]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current != null) {
        window.clearInterval(statusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (routeStops.length > 0) return;

    let cancelled = false;

    function applyGeneratedRoute(
      nextRoutePlaceIds: string[],
      recommendedPlaceIds: string[],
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
        recommendedPlaceIds: uniquePlaceIds(recommendedPlaceIds),
      });
    }

    async function loadInitialRouteFromRag() {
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
              data.places ?? [],
            );
            return;
          }
        }

        const suggestions = await fetchCatalogSuggestionsForGoal(selectedTripGoal, 10);
        if (cancelled || suggestions.length === 0) return;
        mergeCatalogPlaces(suggestions);
        applyGeneratedRoute(
          suggestions.slice(0, Math.min(6, suggestions.length)).map((place) => place.id),
          suggestions.slice(6, 10).map((place) => place.id),
        );
      } catch {
        const suggestions = await fetchCatalogSuggestionsForGoal(selectedTripGoal, 10);
        if (cancelled || suggestions.length === 0) return;
        mergeCatalogPlaces(suggestions);
        applyGeneratedRoute(
          suggestions.slice(0, Math.min(6, suggestions.length)).map((place) => place.id),
          suggestions.slice(6, 10).map((place) => place.id),
        );
      }
    }

    void loadInitialRouteFromRag();

    return () => {
      cancelled = true;
    };
  }, [
    budgetAmount,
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
    travelDates.returnDate,
  ]);

  useEffect(() => {
    async function initMap() {
      if (!mapRef.current) return;

      const leaflet = await import("leaflet");
      const L = (leaflet.default ?? leaflet) as typeof import("leaflet");

      if (
        !document.querySelector(
          `link[href="${LEAFLET_CSS_HREF}"]`,
        )
      ) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = LEAFLET_CSS_HREF;
        link.crossOrigin = "";
        document.head.appendChild(link);
      }

      if (mapInstanceRef.current) {
        (mapInstanceRef.current as import("leaflet").Map).remove();
        mapInstanceRef.current = null;
      }

      const centerLat = departureLocation.lat ?? MINSK_LAT;
      const centerLng = departureLocation.lng ?? MINSK_LNG;

      const map = L.map(mapRef.current, {
        center: [centerLat, centerLng],
        zoom: 7,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        { maxZoom: 19 },
      ).addTo(map);

      mapInstanceRef.current = map;

      setTimeout(() => map.invalidateSize(), 200);
    }

    initMap();

    return () => {
      if (mapInstanceRef.current) {
        (mapInstanceRef.current as import("leaflet").Map).remove();
        mapInstanceRef.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mapInstanceRef.current) return;

    const map = mapInstanceRef.current as import("leaflet").Map;

    import("leaflet").then((leaflet) => {
      const L = (leaflet.default ?? leaflet) as typeof import("leaflet");

      (markersRef.current as L.Layer[]).forEach((m) =>
        m.remove(),
      );
      markersRef.current = [];

      const places = routePlaces;

      places.forEach((place, idx) => {
        const numIcon = L.divIcon({
          className: styles.markerWrap,
          html: `<div class="${styles.markerDot}"><span class="${styles.markerNum}">${idx + 1}</span></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const marker = L.marker(place.coordinates, {
          icon: numIcon,
        })
          .addTo(map)
          .bindPopup(
            `<strong>${catalogDisplayName(place, i18n.language)}</strong><br/>${place.duration || ""}`,
          );
        (markersRef.current as L.Layer[]).push(
          marker,
        );
      });

      if (places.length > 1) {
        const latLngs = places.map(
          (place) => place.coordinates as [number, number],
        );
        const polyline = L.polyline(latLngs, {
          color: getComputedStyle(document.documentElement).getPropertyValue("--c-plum-brand").trim() || "#8A5A78",
          weight: 3,
          opacity: 0.7,
          dashArray: "8, 6",
        }).addTo(map);
        (markersRef.current as L.Layer[]).push(
          polyline,
        );

        const bounds = L.latLngBounds(latLngs);
        map.fitBounds(bounds, { padding: [40, 40] });
      } else if (places.length === 1) {
        map.setView(places[0].coordinates, 10);
      }
    });
  }, [routePlaces, i18n.language]);

  const handleZoomIn = useCallback(() => {
    const map = mapInstanceRef.current as import("leaflet").Map | null;
    if (map) map.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    const map = mapInstanceRef.current as import("leaflet").Map | null;
    if (map) map.zoomOut();
  }, []);

  const handleLocate = useCallback(() => {
    const map = mapInstanceRef.current as import("leaflet").Map | null;
    if (!map) return;
    const lat = departureLocation.lat ?? MINSK_LAT;
    const lng = departureLocation.lng ?? MINSK_LNG;
    map.setView([lat, lng], 10);
  }, [departureLocation]);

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
    (command: RouteCommand, userText: string, recommendedPlaceIds: string[] = []) => {
      const currentIds = routeStops.map((stop) => stop.placeId);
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
        selectedRouteStops: nextIds.map((placeId, order) => ({
          placeId,
          order,
        })),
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
          currentRouteIds: routePlaceIds,
          recommendedPlaceIds: routePlanning.recommendedPlaceIds,
          context: {
            tripGoal: selectedTripGoal,
            customTripGoal: customTripGoal.trim(),
            departureCity:
              departureLocation.city || "Minsk",
            dateRange: `${travelDates.departureDate ?? ""} - ${travelDates.returnDate ?? ""}`,
            language: i18n.language,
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
    selectedTripGoal,
    customTripGoal,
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
        <div ref={mapRef} className={styles.mapContainer} />

        <div className={styles.mapControls}>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleZoomIn}
            aria-label="Zoom in"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleZoomOut}
            aria-label="Zoom out"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleLocate}
            aria-label="Locate"
          >
            <Navigation size={14} />
          </button>
        </div>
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
                  {routeStops.length ? routeStops.map((stop, idx) => {
                    const place = catalogById.get(stop.placeId) ?? null;
                    return (
                      <SortableStop
                        key={stop.placeId}
                        stop={stop}
                        place={place}
                        locale={locale}
                        isFirst={idx === 0}
                        onRemove={() =>
                          removeFromRoute(stop.placeId)
                        }
                        onOpenDetails={() =>
                          openDetails(stop.placeId)
                        }
                        />
                      );
                  }) : (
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
