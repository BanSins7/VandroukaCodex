"use client";

import { MapContainer, TileLayer, Marker, Polyline, useMap } from "react-leaflet";
import { X } from "lucide-react";
import type { ReactElement } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CARTO_OSM_ATTRIBUTION, CARTO_VOYAGER_TILE_URL } from "@/lib/cartoBasemap";
import { useTranslation } from "react-i18next";
import {
  calculateLegSegmentRoute,
  getCachedLegSegmentRoute,
  isLegSegmentGeometryResolved,
  type LegSegmentMode,
} from "@/lib/mapApi";
import { ORIGIN_STOP_ID } from "@/lib/routeLegRouting";
import { catalogCleanName } from "@/lib/catalogLocations";
import { legMapColor, type RouteLeg, type RouteLegMode, type RouteStop } from "@/types/tripRoute";
import styles from "./TripRouteMap.module.scss";
import { MapPointCard } from "./MapPointCard";
import { RouteSuggestionCard } from "./RouteSuggestionCard";
import type { RouteCorridorSegment, RouteNearbySuggestion } from "@/lib/routeNearbySuggestions";
import type { ParticipantTravelPlan } from "@/types/participantTransport";
import { PARTICIPANT_MAP_COLORS, participantMapLineStyle } from "@/lib/participantTransportMap";

function getBrandColor(): string {
  if (typeof window === "undefined") return "#4D7895";
  return getComputedStyle(document.documentElement).getPropertyValue("--c-brand").trim() || "#4D7895";
}

const HTML_ESCAPE_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '\"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPE_ENTITIES[character] ?? character);
}
const ROUTE_FETCH_MAX_ATTEMPTS = 2;

/**
 * Inline lucide-style SVG paths for service-stop marker icons. Inlined
 * (not imported from lucide-react) because Leaflet divIcons render via raw
 * HTML strings, not React subtrees. Sized for 23 px accommodation/restaurant
 * marker dots — lighter stroke-width and tighter viewBox expanse so they sit
 * cleanly inside the small circle without clipping or visual overflow.
 */
const LODGING_MARKER_SVG =
  '<svg width="10" height="9" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 2v11"/><path d="M1 7h16a1.5 1.5 0 0 1 1.5 1.5v5"/><path d="M1 13h18"/><path d="M5 7v6"/></svg>';
const FOOD_MARKER_SVG =
  '<svg width="9" height="9" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 2 8.5 6 6 2"/><path d="M4 11 1.5 16.5l6.5-6.5 6.5 6.5L12 11"/><path d="M8 17h2"/><path d="M6 17H5"/></svg>';

function createLabelIcon(
  name: string,
  active: boolean,
  labelIndex: number,
  isOrigin: boolean,
  stopType?: RouteStop["type"],
) {
  const label = escapeHtml(catalogCleanName(name));
  const typeClass = stopType ? `route-map-marker--${stopType}` : "";
  const markerLabel =
    isOrigin
      ? ""
      : stopType === "accommodation"
        ? LODGING_MARKER_SVG
        : stopType === "restaurant"
          ? FOOD_MARKER_SVG
          : labelIndex;
  return L.divIcon({
    className: "",
    html: `<div class="route-map-marker ${active ? "route-map-marker--active" : ""} ${isOrigin ? "route-map-marker--origin" : ""} ${typeClass}">
      <div class="route-map-marker__dot">${markerLabel}</div>
      <div class="route-map-marker__label">${label}</div>
    </div>`,
    iconSize: [128, 48],
    iconAnchor: [64, 48],
  });
}

function createSuggestionIcon(suggestion: RouteNearbySuggestion, active: boolean) {
  const label = escapeHtml(catalogCleanName(suggestion.name));
  const eventClass = suggestion.kind === "event" ? "route-suggestion-marker--event" : "";
  const dot = suggestion.kind === "event" ? "◆" : "";
  return L.divIcon({
    className: "",
    html: `<div class="route-suggestion-marker ${eventClass} ${active ? "route-suggestion-marker--active" : ""}">
      <div class="route-suggestion-marker__dot">${dot}</div>
      <div class="route-suggestion-marker__label">${label}</div>
    </div>`,
    iconSize: [116, 42],
    iconAnchor: [58, 21],
  });
}

function isValidCoord(value: number): boolean {
  return Number.isFinite(value) && value !== 0;
}

function hasValidCoordinates(stop: RouteStop): boolean {
  return Array.isArray(stop.coordinates)
    && stop.coordinates.length >= 2
    && isValidCoord(stop.coordinates[0])
    && isValidCoord(stop.coordinates[1]);
}

function toCoords(stop: RouteStop) {
  return { lat: stop.coordinates[0], lon: stop.coordinates[1] };
}

function segmentCacheKey(leg: RouteLeg, from: RouteStop, to: RouteStop): string {
  return `${leg.id}:${leg.mode}:${from.coordinates.join(",")}:${to.coordinates.join(",")}`;
}

function buildGeometryRequestKey(stops: RouteStop[], legs: RouteLeg[]): string {
  const stopsKey = stops.map((s) => `${s.id}:${s.coordinates.join(",")}`).join(";");
  const legsKey = legs
    .map((leg) => {
      const from = stops.find((s) => s.id === leg.fromStopId);
      const to = stops.find((s) => s.id === leg.toStopId);
      if (!from || !to) return leg.id;
      return segmentCacheKey(leg, from, to);
    })
    .join("|");
  return `${stopsKey}::${legsKey}`;
}

function resolveSegmentPoints(
  leg: RouteLeg,
  from: RouteStop,
  to: RouteStop
): [number, number][] | null {
  if (!hasValidCoordinates(from) || !hasValidCoordinates(to)) {
    return null;
  }
  const start = toCoords(from);
  const end = toCoords(to);
  const cached = getCachedLegSegmentRoute(leg.mode as LegSegmentMode, start, end);
  if (cached?.geometry?.length && isLegSegmentGeometryResolved(leg.mode as LegSegmentMode, cached.geometry)) {
    return cached.geometry;
  }

  if (leg.mode === "flight") {
    return [from.coordinates, to.coordinates];
  }

  return null;
}

function filterSegmentPoints(points: [number, number][]): [number, number][] {
  return points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

function buildSegmentsFromCache(
  stops: RouteStop[],
  legs: RouteLeg[],
  markUnresolvedAsError = false
): SegmentGeometry[] {
  const next: SegmentGeometry[] = [];

  for (const leg of legs) {
    const from = stops.find((s) => s.id === leg.fromStopId);
    const to = stops.find((s) => s.id === leg.toStopId);
    if (!from || !to) continue;
    if (!hasValidCoordinates(from) || !hasValidCoordinates(to)) continue;

    const resolved = resolveSegmentPoints(leg, from, to);
    const showUnavailableConnector =
      !resolved &&
      markUnresolvedAsError &&
      (leg.mode === "bus" || leg.mode === "train" || leg.mode === "transit");
    next.push({
      legId: leg.id,
      mode: leg.mode,
      points: showUnavailableConnector ? [from.coordinates, to.coordinates] : (resolved ? filterSegmentPoints(resolved) : null),
      status: resolved ? "ready" : markUnresolvedAsError ? "error" : "loading",
    });
  }

  return next;
}

function MapResize() {
  const map = useMap();

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize();
    });
    return () => cancelAnimationFrame(frame);
  }, [map]);

  return null;
}

function FitBounds({ stopsKey, coordinates }: { stopsKey: string; coordinates: [number, number][] }) {
  const map = useMap();
  const prevStopsKeyRef = useRef("");

  useEffect(() => {
    const validCoordinates = coordinates.filter(([lat, lng]) => isValidCoord(lat) && isValidCoord(lng));
    if (validCoordinates.length === 0 || prevStopsKeyRef.current === stopsKey) return;
    const shouldAnimate = prevStopsKeyRef.current !== "";
    prevStopsKeyRef.current = stopsKey;
    try {
      const bounds = L.latLngBounds(validCoordinates);
      map.fitBounds(bounds, { padding: [56, 56], maxZoom: 10, animate: shouldAnimate });
    } catch {
      // Ignore bounds errors from invalid coordinates — map will show at default zoom
    }
  }, [coordinates, map, stopsKey]);

  return null;
}

function FlyToStop({ stop }: { stop: RouteStop | null }) {
  const map = useMap();
  const lastStopId = useRef<string | null>(null);

  useEffect(() => {
    if (!stop || lastStopId.current === stop.id || !hasValidCoordinates(stop)) return;
    lastStopId.current = stop.id;
    try {
      map.flyTo(stop.coordinates, 11, { duration: 0.6 });
    } catch {
      // Ignore flyTo errors from invalid coordinates
    }
  }, [map, stop]);

  return null;
}

type SegmentStatus = "loading" | "ready" | "error";

interface SegmentGeometry {
  legId: string;
  mode: RouteLegMode;
  points: [number, number][] | null;
  status: SegmentStatus;
}

interface TripRouteMapProps {
  stops: RouteStop[];
  legs: RouteLeg[];
  activeStopId: string | null;
  onStopSelect?: (stopId: string) => void;
  onStopDetails?: (stopId: string) => void;
  onStopReorder?: (activeStopId: string, overStopId: string) => void;
  participantPlans?: ParticipantTravelPlan[];
  suggestions?: RouteNearbySuggestion[];
  activeSuggestionId?: string | null;
  suggestionBusyId?: string | null;
  onSuggestionSelect?: (suggestionId: string) => void;
  onSuggestionAdd?: (suggestion: RouteNearbySuggestion) => void;
  onSuggestionDismiss?: (suggestion: RouteNearbySuggestion) => void;
  onRouteGeometryChange?: (segments: RouteCorridorSegment[]) => void;
}

function participantOriginIcon(plan: ParticipantTravelPlan, index: number) {
  const color = PARTICIPANT_MAP_COLORS[plan.colorKey];
  const initials = plan.userName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || String(index + 1);
  return L.divIcon({
    className: "",
    html: `<div class="participant-map-origin" style="--participant-color:${color}"><span>${escapeHtml(initials)}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function participantLineLabel(plan: ParticipantTravelPlan, index: number) {
  const color = PARTICIPANT_MAP_COLORS[plan.colorKey];
  return L.divIcon({
    className: "",
    html: `<div class="participant-map-line-label" style="--participant-color:${color}" aria-hidden="true">${index + 1}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function isMapReorderableStop(stop: RouteStop): boolean {
  return stop.id !== ORIGIN_STOP_ID
    && stop.type !== "free-day"
    && stop.type !== "accommodation"
    && stop.type !== "restaurant";
}

function RouteStopMarker({
  stop,
  stops,
  activeStopId,
  markerLabel,
  onStopSelect,
  onStopReorder,
}: {
  stop: RouteStop;
  stops: RouteStop[];
  activeStopId: string | null;
  markerLabel: number;
  onStopSelect?: (stopId: string) => void;
  onStopReorder?: (activeStopId: string, overStopId: string) => void;
}) {
  const map = useMap();
  const isService = stop.type === "accommodation" || stop.type === "restaurant";
  const draggable = Boolean(onStopReorder && isMapReorderableStop(stop));

  return (
    <Marker
      position={stop.coordinates}
      icon={createLabelIcon(
        stop.name,
        stop.id === activeStopId,
        markerLabel,
        stop.id === ORIGIN_STOP_ID,
        stop.type,
      )}
      zIndexOffset={isService ? -500 : 0}
      draggable={draggable}
      eventHandlers={{
        click: (event) => {
          L.DomEvent.stopPropagation(event.originalEvent);
          onStopSelect?.(stop.id);
        },
        dragstart: () => {
          onStopSelect?.(stop.id);
        },
        dragend: (event) => {
          if (!draggable || !onStopReorder) return;
          const marker = event.target as L.Marker;
          const droppedPoint = map.latLngToContainerPoint(marker.getLatLng());
          marker.setLatLng(stop.coordinates);

          let nearest: { id: string; distance: number } | null = null;
          for (const candidate of stops) {
            if (candidate.id === stop.id || !isMapReorderableStop(candidate) || !hasValidCoordinates(candidate)) continue;
            const point = map.latLngToContainerPoint(L.latLng(candidate.coordinates[0], candidate.coordinates[1]));
            const distance = droppedPoint.distanceTo(point);
            if (!nearest || distance < nearest.distance) nearest = { id: candidate.id, distance };
          }

          // Dragging a pin is an ordering gesture, never a coordinate edit.
          // Require a nearby destination pin so ordinary map panning/dragging
          // cannot accidentally reshuffle the itinerary.
          if (nearest && nearest.distance <= 110) {
            onStopReorder(stop.id, nearest.id);
          }
        },
      }}
    />
  );
}

function RouteSuggestionMarker({
  suggestion,
  active,
  onSelect,
}: {
  suggestion: RouteNearbySuggestion;
  active: boolean;
  onSelect?: (suggestionId: string) => void;
}) {
  return (
    <Marker
      position={suggestion.coordinates}
      icon={createSuggestionIcon(suggestion, active)}
      zIndexOffset={-260}
      keyboard
      title={suggestion.name}
      eventHandlers={{
        click: (event) => {
          L.DomEvent.stopPropagation(event.originalEvent);
          onSelect?.(suggestion.id);
        },
      }}
    />
  );
}

export function TripRouteMap({
  stops,
  legs,
  activeStopId,
  onStopSelect,
  onStopDetails,
  onStopReorder,
  participantPlans = [],
  suggestions = [],
  activeSuggestionId = null,
  suggestionBusyId = null,
  onSuggestionSelect,
  onSuggestionAdd,
  onSuggestionDismiss,
  onRouteGeometryChange,
}: TripRouteMapProps) {
  const { t } = useTranslation();
  const geometryRequestKey = useMemo(() => buildGeometryRequestKey(stops, legs), [stops, legs]);
  const stopsKey = useMemo(
    () => stops.map((s) => `${s.id}:${s.coordinates[0]},${s.coordinates[1]}`).join(","),
    [stops]
  );
  const lastResolvedKey = useRef("");
  const stopsRef = useRef(stops);
  const legsRef = useRef(legs);
  stopsRef.current = stops;
  legsRef.current = legs;

  const [segments, setSegments] = useState<SegmentGeometry[]>(() => buildSegmentsFromCache(stops, legs));
  const [routeError, setRouteError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [legendVisible, setLegendVisible] = useState(true);
  const [visibleParticipants, setVisibleParticipants] = useState<Set<string>>(
    () => new Set(participantPlans.map((plan) => plan.membershipId))
  );
  const participantIdsKey = useMemo(
    () => participantPlans.map((plan) => plan.membershipId).sort().join("|"),
    [participantPlans]
  );

  useEffect(() => {
    setVisibleParticipants((current) => {
      const validIds = new Set(participantIdsKey ? participantIdsKey.split("|") : []);
      const next = new Set(Array.from(current).filter((id) => validIds.has(id)));
      for (const id of validIds) {
        if (!current.has(id) && !next.has(id)) next.add(id);
      }
      if (next.size === current.size && Array.from(next).every((id) => current.has(id))) {
        return current;
      }
      return next;
    });
  }, [participantIdsKey]);

  const visiblePlans = useMemo(
    () => participantPlans.filter((plan) => visibleParticipants.has(plan.membershipId)),
    [participantPlans, visibleParticipants]
  );
  const participantLines = useMemo(
    () => visiblePlans.flatMap((plan, planIndex) => plan.legs.flatMap((leg) => {
      const points = (leg.status === "ready" && leg.geometry?.length ? leg.geometry : [leg.from.coordinates, leg.to.coordinates])
        .filter(([lat, lng]) => isValidCoord(lat) && isValidCoord(lng)) as [number, number][];
      if (points.length < 2) return [];
      return [{ plan, planIndex, leg, points }];
    })),
    [visiblePlans]
  );

  const activeStop = useMemo(
    () => stops.find((s) => s.id === activeStopId) ?? null,
    [stops, activeStopId]
  );
  const activeSuggestion = useMemo(
    () => suggestions.find((suggestion) => suggestion.id === activeSuggestionId) ?? null,
    [activeSuggestionId, suggestions]
  );
  const markerLabelById = useMemo(() => {
    const labels = new Map<string, number>();
    let attractionIndex = 0;
    for (const stop of stops) {
      if (
        stop.id === ORIGIN_STOP_ID ||
        stop.type === "accommodation" ||
        stop.type === "restaurant"
      ) {
        continue;
      }
      attractionIndex += 1;
      labels.set(stop.id, attractionIndex);
    }
    return labels;
  }, [stops]);

  const mapCoordinates = useMemo<[number, number][]>(() => {
    const routeCoordinates = stops.filter(hasValidCoordinates).map((stop) => stop.coordinates);
    const participantCoordinates = visiblePlans.flatMap((plan) =>
      plan.legs.flatMap((leg) => [leg.from.coordinates, leg.to.coordinates])
    ).filter(([lat, lng]) => isValidCoord(lat) && isValidCoord(lng));
    return [...routeCoordinates, ...participantCoordinates];
  }, [stops, visiblePlans]);
  const fitKey = useMemo(() => mapCoordinates.map((point) => point.join(",")).join(";"), [mapCoordinates]);

  const center = useMemo<[number, number]>(() => {
    if (mapCoordinates.length === 0) return [53.7098, 27.9534];
    const lat = mapCoordinates.reduce((sum, point) => sum + point[0], 0) / mapCoordinates.length;
    const lng = mapCoordinates.reduce((sum, point) => sum + point[1], 0) / mapCoordinates.length;
    return [lat, lng];
  }, [mapCoordinates]);

  const isGeometryLoading = segments.some((segment) => segment.status === "loading");
  const resolvedRouteSegments = useMemo<RouteCorridorSegment[]>(() => {
    const legById = new Map(legs.map((leg) => [leg.id, leg]));
    return segments.flatMap((segment) => {
      // Suggestions must follow real, resolved ground geometry only. Never use
      // unavailable semantic connectors or flight chords as a drivable corridor.
      if (segment.status !== "ready" || segment.mode === "flight" || !segment.points) return [];
      const leg = legById.get(segment.legId);
      if (!leg) return [];

      const points: [number, number][] = [];
      for (const point of segment.points) {
        if (!isValidCoord(point[0]) || !isValidCoord(point[1])) continue;
        const previous = points[points.length - 1];
        if (previous && previous[0] === point[0] && previous[1] === point[1]) continue;
        points.push(point);
      }
      if (points.length < 2) return [];

      return [{
        legId: leg.id,
        fromStopId: leg.fromStopId,
        toStopId: leg.toStopId,
        points,
      } satisfies RouteCorridorSegment];
    });
  }, [legs, segments]);
  const geometryCallbackKeyRef = useRef("");

  useEffect(() => {
    if (!onRouteGeometryChange) return;
    // Invalidate the parent corridor immediately when stops/legs change. This
    // prevents stale recommendations from the previous route while new geometry
    // is still loading or if routing ultimately fails.
    geometryCallbackKeyRef.current = "";
    onRouteGeometryChange([]);
  }, [geometryRequestKey, onRouteGeometryChange]);

  useEffect(() => {
    if (!onRouteGeometryChange || isGeometryLoading || resolvedRouteSegments.length === 0) return;
    const key = resolvedRouteSegments
      .map((segment) => `${segment.legId}:${segment.points
        .map((point) => `${point[0].toFixed(5)},${point[1].toFixed(5)}`)
        .join(";")}`)
      .join("|");
    if (geometryCallbackKeyRef.current === key) return;
    geometryCallbackKeyRef.current = key;
    onRouteGeometryChange(resolvedRouteSegments);
  }, [isGeometryLoading, onRouteGeometryChange, resolvedRouteSegments]);

  const fetchLegGeometry = useCallback(async (leg: RouteLeg, from: RouteStop, to: RouteStop) => {
    if (leg.mode === "flight") {
      return [from.coordinates, to.coordinates] as [number, number][];
    }

    const start = toCoords(from);
    const end = toCoords(to);

    for (let attempt = 1; attempt <= ROUTE_FETCH_MAX_ATTEMPTS; attempt += 1) {
      const result = await calculateLegSegmentRoute(start, end, leg.mode as LegSegmentMode);
      if (result?.geometry?.length && isLegSegmentGeometryResolved(leg.mode as LegSegmentMode, result.geometry)) {
        return result.geometry;
      }
      if (attempt < ROUTE_FETCH_MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
      }
    }

    return null;
  }, []);

  useEffect(() => {
    if (geometryRequestKey === lastResolvedKey.current) return;
    const currentStops = stopsRef.current;
    const currentLegs = legsRef.current;

    const cachedSegments = buildSegmentsFromCache(currentStops, currentLegs);
    setSegments(cachedSegments);
    setRouteError(false);

    const pendingLegs = currentLegs.filter((leg) => {
      if (leg.mode === "flight") return false;
      const from = currentStops.find((s) => s.id === leg.fromStopId);
      const to = currentStops.find((s) => s.id === leg.toStopId);
      if (!from || !to) return false;

      const cached = getCachedLegSegmentRoute(leg.mode as LegSegmentMode, toCoords(from), toCoords(to));
      return !(
        cached?.geometry?.length &&
        isLegSegmentGeometryResolved(leg.mode as LegSegmentMode, cached.geometry)
      );
    });

    if (pendingLegs.length === 0) {
      lastResolvedKey.current = geometryRequestKey;
      return;
    }

    let cancelled = false;

    void (async () => {
      const results = await Promise.all(pendingLegs.map(async (leg) => {
        const from = currentStops.find((s) => s.id === leg.fromStopId);
        const to = currentStops.find((s) => s.id === leg.toStopId);
        if (!from || !to) return { leg, points: null };

        const points = await fetchLegGeometry(leg, from, to);
        return { leg, points };
      }));

      if (cancelled) return;

      const hadRoadError = results.some(({ leg, points }) =>
        !points && (leg.mode === "drive" || leg.mode === "walk")
      );
      const hadSemanticFallback = results.some(({ leg, points }) =>
        !points && (leg.mode === "train" || leg.mode === "bus" || leg.mode === "transit")
      );
      lastResolvedKey.current = geometryRequestKey;
      setRouteError(hadRoadError);
      setSegments(buildSegmentsFromCache(currentStops, currentLegs, hadRoadError || hadSemanticFallback));
    })();

    return () => {
      cancelled = true;
    };
  }, [geometryRequestKey, fetchLegGeometry, retryTick]);

  const handleRetryRouting = () => {
    lastResolvedKey.current = "";
    setRouteError(false);
    setSegments(buildSegmentsFromCache(stops, legs));
    setRetryTick((tick) => tick + 1);
  };

  return (
    <div className={styles.wrap}>
      <MapContainer center={center} zoom={8} scrollWheelZoom className={styles.map}>
        <TileLayer
          attribution={CARTO_OSM_ATTRIBUTION}
          url={CARTO_VOYAGER_TILE_URL}
          maxZoom={19}
          detectRetina
        />
        <MapResize />
        <FitBounds stopsKey={`${stopsKey}:${fitKey}`} coordinates={mapCoordinates} />
        <FlyToStop stop={activeStop} />

        {segments.flatMap((segment) => {
          if (!segment.points || (segment.status !== "ready" && segment.status !== "error")) return [];

          const brandColor = getBrandColor();
          const color = legMapColor(segment.mode);
          const isDashed = segment.mode !== "drive";
          const isUnavailable = segment.status === "error";
          const layers = [];

          if (segment.mode === "drive") {
            layers.push(
              <Polyline
                key={`${segment.legId}-shadow`}
                positions={segment.points}
                pathOptions={{
                  color: brandColor,
                  weight: 9,
                  opacity: 0.12,
                  lineCap: "round",
                  lineJoin: "round",
                }}
              />
            );
          }

          layers.push(
            <Polyline
              key={segment.legId}
              positions={segment.points}
              pathOptions={{
                color,
                weight: segment.mode === "drive" ? 5 : 4,
                opacity: isUnavailable ? 0.48 : 0.92,
                dashArray: isUnavailable ? "2 10" : isDashed ? "10 8" : undefined,
                lineCap: "round",
                lineJoin: "round",
              }}
            />
          );

          return layers;
        })}

        {participantLines.flatMap(({ plan, planIndex, leg, points }) => {
          const geometryUnavailable =
            leg.status === "unavailable" ||
            !leg.geometry?.length ||
            plan.status === "stale" ||
            plan.status === "unavailable";
          const style = participantMapLineStyle(plan.colorKey, geometryUnavailable);
          const midpoint = points[Math.floor(points.length / 2)]!;
          return [
            <Polyline
              key={`participant-${plan.membershipId}-${leg.id}`}
              positions={points}
              pathOptions={{ ...style, lineCap: "round", lineJoin: "round" }}
            />,
            <Marker
              key={`participant-label-${plan.membershipId}-${leg.id}`}
              position={midpoint}
              icon={participantLineLabel(plan, planIndex)}
              interactive={false}
              zIndexOffset={350}
            />,
          ];
        })}

        {visiblePlans.map((plan, index) => (
          <Marker
            key={`participant-origin-${plan.membershipId}`}
            position={plan.origin.coordinates}
            icon={participantOriginIcon(plan, index)}
            keyboard={false}
            title={`${plan.userName}: ${plan.origin.label}`}
            zIndexOffset={500}
          />
        ))}

        {/* Thin connector lines from service stops (food/lodging) back to
            their nearest attraction on the same day — visually clear that
            these are auxiliary points belonging to a specific tour stop. */}
        {(() => {
          const serviceStops = stops.filter(
            (s) => s.type === "accommodation" || s.type === "restaurant"
          );
          if (serviceStops.length === 0) return null;
          const attractionStops = stops.filter(
            (s) =>
              (s.type === "attraction" ||
              s.type === "start" ||
              s.type === "custom" ||
              !s.type) &&
              hasValidCoordinates(s)
          );
          const connectors: ReactElement[] = [];
          for (const service of serviceStops) {
            if (!hasValidCoordinates(service)) continue;
            // Prefer explicit anchorId; otherwise nearest attraction same day.
            let anchor: RouteStop | undefined;
            if (service.anchorId) {
              anchor = attractionStops.find(
                (a) => a.id === service.anchorId || a.placeId === service.anchorId
              );
            }
            if (!anchor) {
              const sameDay = attractionStops.filter((a) => a.day === service.day);
              const pool = sameDay.length > 0 ? sameDay : attractionStops;
              anchor = pool
                .map((a) => ({
                  a,
                  d:
                    (a.coordinates[0] - service.coordinates[0]) ** 2 +
                    (a.coordinates[1] - service.coordinates[1]) ** 2,
                }))
                .sort((x, y) => x.d - y.d)[0]?.a;
            }
            if (!anchor) continue;
            const connectorColor =
              service.type === "accommodation"
                ? "#f97316"
                : "#dc2626";
            connectors.push(
              <Polyline
                key={`svc-${service.id}`}
                positions={[service.coordinates, anchor.coordinates]}
                pathOptions={{
                  color: connectorColor,
                  weight: 1.5,
                  opacity: 0.55,
                  dashArray: "3 5",
                  lineCap: "round",
                }}
              />
            );
          }
          return connectors;
        })()}

        {suggestions.map((suggestion) => (
          <RouteSuggestionMarker
            key={`suggestion-${suggestion.id}`}
            suggestion={suggestion}
            active={suggestion.id === activeSuggestionId}
            onSelect={onSuggestionSelect}
          />
        ))}

        {stops.filter(hasValidCoordinates).map((stop) => (
          <RouteStopMarker
            key={stop.id}
            stop={stop}
            stops={stops}
            activeStopId={activeStopId}
            markerLabel={markerLabelById.get(stop.id) ?? 0}
            onStopSelect={onStopSelect}
            onStopReorder={onStopReorder}
          />
        ))}
        {activeStop && activeStop.id !== ORIGIN_STOP_ID ? (
          <MapPointCard
            key={activeStop.id}
            stop={activeStop}
            onClose={() => onStopSelect?.("")}
            onMoreInfo={onStopDetails
              ? () => onStopDetails(activeStop.placeId ?? activeStop.id)
              : undefined}
          />
        ) : null}
        {activeSuggestion && onSuggestionAdd && onSuggestionDismiss ? (
          <RouteSuggestionCard
            key={activeSuggestion.id}
            suggestion={activeSuggestion}
            busy={suggestionBusyId === activeSuggestion.id}
            onClose={() => onSuggestionSelect?.("")}
            onAdd={onSuggestionAdd}
            onDismiss={onSuggestionDismiss}
          />
        ) : null}
      </MapContainer>

  {isGeometryLoading && (
    <div className={styles.loadingOverlay} role="status" aria-live="polite">
      <div className={styles.loadingShimmer}>
        <div className={styles.loadingRing} />
        <div className={styles.loadingBar}>
          <span />
          <span />
          <span />
        </div>
        <span className={styles.loadingLabel}>{t("tripWorkspace.route.mapBuilding")}</span>
      </div>
    </div>
  )}

      {!isGeometryLoading && routeError && (
        <div className={styles.routeStatus} role="alert">
          <span>{t("tripWorkspace.route.mapError")}</span>
          <button type="button" className={styles.routeStatusRetry} onClick={handleRetryRouting}>
            {t("common.retry")}
          </button>
        </div>
      )}

      {legendVisible && (
        <div className={styles.legend} aria-label={t("tripWorkspace.route.legend.title")}>
          <span><i className={styles.legendAttraction} />{t("tripWorkspace.route.legend.attractions")}</span>
          <span><i className={styles.legendAccommodation} />{t("tripWorkspace.route.legend.hotels")}</span>
          <span><i className={styles.legendRestaurant} />{t("tripWorkspace.route.legend.restaurants")}</span>
          <span><i className={styles.legendStart} />{t("tripWorkspace.route.legend.start")}</span>
          {suggestions.length > 0 && (
            <span><i className={styles.legendSuggestion} />{t("tripWorkspace.route.legend.suggestions")}</span>
          )}
          <button
            type="button"
            className={styles.legendClose}
            onClick={() => setLegendVisible(false)}
            aria-label={t("common.close")}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {legendVisible && participantPlans.length > 0 && (
        <div className={styles.participantLegend} aria-label={t("participantTransport.mapLegend")}>
          <strong>{t("participantTransport.mapLayers")}</strong>
          {participantPlans.map((plan, index) => {
            const lineStyle = participantMapLineStyle(plan.colorKey, plan.status === "unavailable" || plan.status === "stale");
            const checked = visibleParticipants.has(plan.membershipId);
            return (
              <label key={plan.membershipId}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => setVisibleParticipants((current) => {
                    const next = new Set(current);
                    if (next.has(plan.membershipId)) next.delete(plan.membershipId);
                    else next.add(plan.membershipId);
                    return next;
                  })}
                />
                <i style={{
                  borderColor: lineStyle.color,
                  borderTopStyle: lineStyle.dashArray ? "dashed" : "solid",
                  borderTopWidth: `${Math.max(2, lineStyle.weight - 2)}px`,
                }} />
                <span>{index + 1}. {plan.userName}</span>
                <small>{t(`participantTransport.modes.${plan.mode}`)} · {t(`participantTransport.status.${plan.status}`)}</small>
              </label>
            );
          })}
        </div>
      )}

      {participantPlans.length > 0 && (
        <details className={styles.participantTextAlternative}>
          <summary>{t("participantTransport.textAlternative")}</summary>
          <ol>
            {participantPlans.map((plan) => (
              <li key={plan.membershipId}>
                <strong>{plan.userName}</strong>: {plan.origin.label} → {plan.transit.map((place) => `${place.label} → `)}{plan.destination.label} → {plan.returnPlace.label}. {t(`participantTransport.modes.${plan.mode}`)}, {t(`participantTransport.status.${plan.status}`)}.
              </li>
            ))}
          </ol>
        </details>
      )}

      <div className={styles.vignette} aria-hidden />
    </div>
  );
}
