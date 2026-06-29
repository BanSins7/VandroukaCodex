"use client";

import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import { useState, useEffect, useMemo, useRef, type RefCallback } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "motion/react";
import { BELARUS_CITIES } from "../constants";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Button, Avatar } from "./ui";
import {
  Navigation, MapPin, MessageSquare,
  ChevronUp, ChevronDown, Users, X, Car, Bus, ChevronLeft, TrainFront, Plane, Clock,
} from "lucide-react";
import { cn } from "../lib/utils";
import { catalogCleanName } from "../lib/catalogLocations";
import {
  geocodeCity,
  calculateRoute,
  calculateMultiRouteAlternatives,
  calculateTransportCost,
  fetchPublicTransportRoute,
  formatDistance,
  formatDuration,
  type PublicTransportOption,
  type RouteAlternative,
  type RouteInstruction,
  type TransportMode,
} from "../lib/mapApi";
import { showToast } from "../lib/toast";
import { useAuthStore } from "../store/authStore";
import { useTripsStore } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { useSearchParams, useRouter } from "next/navigation";
import { useIsMobile } from "../hooks/useMediaQuery";
import styles from "./MapView.module.scss";

// ── Marker icons ──────────────────────────────────────────────────────────────

const ROUTE_COLORS = [
  "#0ea5e9", "#6366f1", "#10b981", "#f59e0b",
  "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6",
];

const createNumberedIcon = (num: number, color: string, name?: string) =>
  L.divIcon({
    className: "",
    html: `<div style="
      display:flex;flex-direction:column;align-items:center;gap:2px;
    ">
      <div style="
        background:${color};width:28px;height:28px;border-radius:50%;
        border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.3);
        display:flex;align-items:center;justify-content:center;
        color:white;font-size:11px;font-weight:700;line-height:1;
      ">${num}</div>
      ${
        name
          ? `<div style="
              background:rgba(255,255,255,.92);color:#000;
              font-size:10px;font-weight:600;line-height:1.3;
              padding:2px 6px;border-radius:4px;
              white-space:nowrap;max-width:110px;
              overflow:hidden;text-overflow:ellipsis;
              box-shadow:0 1px 3px rgba(0,0,0,.12);
            ">${name.replace(/"/g, "&quot;")}</div>`
          : ""
      }
    </div>`,
    iconSize: name ? [130, 54] : [28, 28],
    iconAnchor: name ? [65, 54] : [14, 14],
  });

const createLiveUserIcon = (name: string, color: string) =>
  L.divIcon({
    className: "",
    html: `<div style="
      display:flex;flex-direction:column;align-items:center;gap:2px;
    ">
      <div style="
        width:34px;height:34px;border-radius:50%;
        background:${color};
        border:3px solid white;
        box-shadow:0 2px 10px rgba(0,0,0,.35);
        display:flex;align-items:center;justify-content:center;
        color:white;font-size:13px;font-weight:700;
      ">${name.slice(0, 1).toUpperCase()}</div>
      <div style="
        background:rgba(0,0,0,.7);color:#fff;
        font-size:10px;padding:2px 5px;border-radius:4px;
        white-space:nowrap;max-width:80px;
        overflow:hidden;text-overflow:ellipsis;
      ">${name.split(" ")[0]}</div>
    </div>`,
    iconSize: [34, 52],
    iconAnchor: [17, 52],
  });

const ROUTE_MODE_COLORS: Record<string, string> = {
  drive: "#f97316",
  walk: "#64748b",
  bus: "#2563eb",
  tram: "#7c3aed",
  trolleybus: "#0891b2",
  metro: "#dc2626",
  rail: "#16a34a",
};

function normalizeTransitMode(mode?: string) {
  return mode?.toLowerCase().replace(/_/g, "-");
}

function yandexLang(language: string): string {
  if (language.startsWith("en")) return "en_US";
  if (language.startsWith("be")) return "be_BY";
  return "ru_RU";
}

function formatScheduleTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function transportIcon(type: PublicTransportOption["transportType"]) {
  if (type === "train" || type === "suburban") return TrainFront;
  if (type === "flight") return Plane;
  return Bus;
}

function getRouteInstructionColor(instruction: RouteInstruction, driveColor: string) {
  if (instruction.type === "drive") return driveColor;
  if (instruction.type === "walk") return ROUTE_MODE_COLORS.walk;

  const mode = normalizeTransitMode(instruction.mode);
  return (mode && ROUTE_MODE_COLORS[mode]) || ROUTE_MODE_COLORS.bus;
}

function distanceBetween(a: [number, number], b: [number, number]) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function orderRoutePoints<T extends { coordinates: [number, number] }>(points: T[]): T[] {
  if (points.length < 3) return points;

  // Full nearest-neighbor over all points (no fixed first/last)
  // Start from the point with the smallest mean distance to others (geographic centroid nearest)
  const remaining = [...points];
  let bestStartIdx = 0;
  let bestStartScore = Infinity;
  remaining.forEach((p, i) => {
    const totalDist = remaining.reduce((sum, q, j) => j === i ? sum : sum + distanceBetween(p.coordinates, q.coordinates), 0);
    if (totalDist < bestStartScore) { bestStartScore = totalDist; bestStartIdx = i; }
  });

  const ordered: T[] = [];
  const unvisited = [...remaining];
  let current = unvisited.splice(bestStartIdx, 1)[0];
  ordered.push(current);

  while (unvisited.length > 0) {
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    unvisited.forEach((point, index) => {
      const distance = distanceBetween(current.coordinates, point.coordinates);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    current = unvisited.splice(nearestIndex, 1)[0];
    ordered.push(current);
  }

  return ordered;
}

// ── useBrandColor — реактивно читает --c-brand из CSS-переменных темы ─────────

function useBrandColor(fallback = "#0ea5e9"): string {
  const read = () =>
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement).getPropertyValue("--c-brand").trim() || fallback
      : fallback;

  const [color, setColor] = useState(read);

  useEffect(() => {
    setColor(read());
    const observer = new MutationObserver(() => setColor(read()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return color;
}

// ── MapController ─────────────────────────────────────────────────────────────

function MapController({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, zoom, map]);
  return null;
}

// ── FlyToPoint ────────────────────────────────────────────────────────────────

function FlyToPoint({ coords }: { coords: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(coords, Math.max(map.getZoom(), 13), { duration: 0.8 });
  }, [coords, map]);
  return null;
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface UserRoute {
  userId: string;
  name: string;
  avatar?: string;
  departureCity: string;
  arrivalCity: string;
  transportCost: number;
  distance?: number;
  duration?: number;
  routeGeometry?: [number, number][];
}

// ── MapView ───────────────────────────────────────────────────────────────────

export function MapView() {
  const { t, i18n } = useTranslation();
  const { user } = useAuthStore();
  const router = useRouter();
  const activeTrip = useTripsStore((s) =>
    s.activeTrip ? s.trips.find((t) => t.id === s.activeTrip) ?? null : null
  );
  const activeTripId = activeTrip?.id ?? null;
  const setMemberTransportCost = useTripsStore((s) => s.setMemberTransportCost);
  const setRoute = useTripsStore((s) => s.setRoute);
  const isMobile = useIsMobile();

  // Route points — единственный источник из tripsStore
  const effectiveRoutePoints = useMemo(() => (
    activeTrip?.route?.points?.map((p, idx) => ({
      id: `${activeTrip.id}-${idx}`,
      name: catalogCleanName(p.name),
      coordinates: p.coordinates,
      description: p.description,
      estimatedTime: p.estimatedTime,
      estimatedCost: p.estimatedCost,
    })) ?? activeTrip?.routePoints?.map((p) => ({
      ...p,
      name: catalogCleanName(p.name, p.id),
    })) ?? []
  ), [activeTrip]);
  const orderedRoutePoints = useMemo(
    () => orderRoutePoints(effectiveRoutePoints),
    [effectiveRoutePoints]
  );

  // Инициализируем userRoutes из реальных участников
  // After the server fix, activeTrip.members already includes the owner with role="organizer".
  const [userRoutes, setUserRoutes] = useState<UserRoute[]>(() => {
    return (activeTrip?.members ?? []).map((m) => ({
      userId: m.id,
      name: m.id === (user?.id ?? "") ? (user?.name ?? m.name) : m.name,
      avatar: m.avatar,
      departureCity: "Минск",
      arrivalCity: "Минск",
      transportCost: 0,
    }));
  });

  const [showRoutePanel, setShowRoutePanel] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [routeMenuOpen, setRouteMenuOpen] = useState(false);
  const [transportMode, setTransportMode] = useState<TransportMode>("driving");
  const [focusedPointIdx, setFocusedPointIdx] = useState<number | null>(null);
  const markerRefs = useRef<(L.Marker | null)[]>([]);
  const brandColor = useBrandColor();
  const [roadRouteGeometry, setRoadRouteGeometry] = useState<[number, number][] | null>(null);
  const [roadRouteInfo, setRoadRouteInfo] = useState<{
    distance: number;
    duration: number;
    instructions: RouteInstruction[];
  } | null>(null);
  const [roadRouteAlternatives, setRoadRouteAlternatives] = useState<RouteAlternative[]>([]);
  const [selectedRouteAlternativeId, setSelectedRouteAlternativeId] = useState<string | null>(null);
  const [hasChosenRouteAlternative, setHasChosenRouteAlternative] = useState(false);
  const [isLoadingRoadRoute, setIsLoadingRoadRoute] = useState(false);
  const [publicTransportOptions, setPublicTransportOptions] = useState<PublicTransportOption[]>([]);
  const [publicTransportError, setPublicTransportError] = useState<string | null>(null);

  // Focus on a specific place when navigated from Planner "Show on map"
  const searchParams = useSearchParams();
  const _flyLat = searchParams ? parseFloat(searchParams.get("lat") ?? "") : NaN;
  const _flyLng = searchParams ? parseFloat(searchParams.get("lng") ?? "") : NaN;
  const hasFlyTarget = Number.isFinite(_flyLat) && Number.isFinite(_flyLng) && (_flyLat !== 0 || _flyLng !== 0);
  const flyTarget: [number, number] | null = hasFlyTarget ? [_flyLat, _flyLng] : null;

  const hasRoutePoints = orderedRoutePoints.length > 0;
  const center: [number, number] = hasRoutePoints
    ? orderedRoutePoints[0].coordinates
    : [53.7098, 27.9534];
  const routePositions: [number, number][] = useMemo(
    () => orderedRoutePoints.map((p) => p.coordinates),
    [orderedRoutePoints]
  );
  const selectedRouteAlternative = useMemo(
    () =>
      roadRouteAlternatives.find((alternative) => alternative.id === selectedRouteAlternativeId) ??
      roadRouteAlternatives[0] ??
      null,
    [roadRouteAlternatives, selectedRouteAlternativeId]
  );
  const savedRouteAlternativeId = activeTrip?.route?.selectedRouteAlternative?.id ?? null;

  // Group members exist when the trip has more than one participant (owner included)
  const hasGroupMembers = (activeTrip?.members?.length ?? 0) > 1;

  // ── Построение реального маршрута по дорогам ─────────────────────────────

  useEffect(() => {
    if (orderedRoutePoints.length < 2) {
      setRoadRouteGeometry(null);
      setRoadRouteInfo(null);
      setRoadRouteAlternatives([]);
      setSelectedRouteAlternativeId(null);
      setHasChosenRouteAlternative(false);
      setIsLoadingRoadRoute(false);
      setPublicTransportOptions([]);
      setPublicTransportError(null);
      return;
    }

    let cancelled = false;

    // Сразу показываем загрузку и сбрасываем старые данные
    setIsLoadingRoadRoute(true);
    setRoadRouteInfo(null);
    setRoadRouteAlternatives([]);
    setHasChosenRouteAlternative(false);
    setPublicTransportOptions([]);
    setPublicTransportError(null);

    const timer = setTimeout(() => {
      const points = orderedRoutePoints.map((p) => ({
        lat: p.coordinates[0],
        lon: p.coordinates[1],
      }));

      calculateMultiRouteAlternatives(points, transportMode).then(async (alternatives) => {
        if (cancelled) return;
        const result = alternatives[0] ?? null;
        setRoadRouteAlternatives(alternatives);
        const savedId = savedRouteAlternativeId;
        const selectedId = savedId && alternatives.some((alternative) => alternative.id === savedId)
          ? savedId
          : result?.id ?? null;
        setSelectedRouteAlternativeId(selectedId);
        setHasChosenRouteAlternative(Boolean(selectedId && selectedId === savedId));
        if (result) {
          setRoadRouteInfo({
            distance: result.distance,
            duration: result.duration,
            instructions: result.instructions ?? [],
          });
        } else {
          setRoadRouteGeometry(null);
          setRoadRouteInfo(null);
        }

        if (transportMode === "transit") {
          const from = orderedRoutePoints[0]?.name ?? "";
          const to = orderedRoutePoints[orderedRoutePoints.length - 1]?.name ?? "";
          const date = new Date().toISOString().slice(0, 10);
          const response = await fetchPublicTransportRoute({
            from,
            to,
            date,
            lang: yandexLang(i18n.language),
          });
          if (cancelled) return;
          setPublicTransportOptions(response.options ?? []);
          setPublicTransportError(response.error ?? (response.options?.length ? null : "YANDEX_ROUTE_NOT_FOUND"));
        }
        setIsLoadingRoadRoute(false);
      });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [orderedRoutePoints, transportMode, i18n.language, savedRouteAlternativeId]);

  useEffect(() => {
    if (!selectedRouteAlternative) {
      setRoadRouteGeometry(null);
      setRoadRouteInfo(null);
      return;
    }

    setRoadRouteGeometry(selectedRouteAlternative.geometry);
    setRoadRouteInfo({
      distance: selectedRouteAlternative.distance,
      duration: selectedRouteAlternative.duration,
      instructions: selectedRouteAlternative.instructions ?? [],
    });
  }, [selectedRouteAlternative]);

  useEffect(() => {
    if (focusedPointIdx === null) return;
    const timer = setTimeout(() => {
      markerRefs.current[focusedPointIdx]?.openPopup();
    }, 900);
    return () => clearTimeout(timer);
  }, [focusedPointIdx]);

  // ── Handlers ────────────────────────────────────────────────────────────────

  const updateUserRoute = (userId: string, updates: Partial<UserRoute>) => {
    setUserRoutes((prev) =>
      prev.map((r) => (r.userId === userId ? { ...r, ...updates } : r))
    );
  };

  const calculateRealRoute = async (userId: string, from: string, to: string) => {
    if (from === to) return;
    setIsCalculating(true);
    showToast.loading(t("mapViewExtra.calculating", t("mapExtra.calculating")));
    try {
      const [startCoords, endCoords] = await Promise.all([
        geocodeCity(from, "Belarus"),
        geocodeCity(to, "Belarus"),
      ]);
      if (!startCoords || !endCoords) {
        showToast.error(t("mapExtra.coordsError"));
        return;
      }
      const route = await calculateRoute(startCoords, endCoords, transportMode);
      if (!route) { showToast.error(t("mapExtra.routeError")); return; }
      const cost = calculateTransportCost(route.distance);
      updateUserRoute(userId, {
        transportCost: cost,
        distance: route.distance,
        duration: route.duration,
        routeGeometry: route.geometry,
      });
      if (activeTripId) setMemberTransportCost(activeTripId, userId, cost);
      showToast.success(`${formatDistance(route.distance)}, ${formatDuration(route.duration)}`);
    } catch {
      showToast.error(t("mapExtra.calcError"));
    } finally {
      setIsCalculating(false);
    }
  };

  const handleCityChange = (
    userId: string,
    field: "departureCity" | "arrivalCity",
    value: string
  ) => {
    const route = userRoutes.find((r) => r.userId === userId);
    if (!route) return;
    updateUserRoute(userId, { [field]: value });
    const dep = field === "departureCity" ? value : route.departureCity;
    const arr = field === "arrivalCity" ? value : route.arrivalCity;
    if (dep && arr) calculateRealRoute(userId, dep, arr);
  };

  const getInstructionTitle = (instruction: RouteInstruction) => {
    if (instruction.type === "drive") return t("map.drive");
    if (instruction.type === "walk") return t("map.walk");

    const mode = normalizeTransitMode(instruction.mode);
    const modeLabel = mode
      ? t(`map.transportModes.${mode}`, { defaultValue: instruction.mode })
      : t("map.publicTransport");

    return instruction.line ? `${modeLabel} ${instruction.line}` : modeLabel;
  };

  const publicTransportUnavailableText =
    publicTransportError === "YANDEX_RASP_API_KEY_NOT_CONFIGURED"
      ? t("map.apiKeyNotConfigured")
      : publicTransportError === "YANDEX_ROUTE_NOT_FOUND"
        ? t("map.noPublicTransportOptionsFound")
        : t("map.publicTransportUnavailable");

  const handleUseRouteAlternative = (alternative: RouteAlternative) => {
    setSelectedRouteAlternativeId(alternative.id);
    setHasChosenRouteAlternative(true);

    if (activeTripId && activeTrip?.route) {
      setRoute(activeTripId, {
        ...activeTrip.route,
        selectedRouteAlternative: {
          id: alternative.id,
          label: alternative.label,
          color: alternative.color,
          mode: alternative.mode,
          distance: alternative.distance,
          duration: alternative.duration,
          estimatedCost: alternative.estimatedCost,
          geometry: alternative.geometry,
        },
        budget: activeTrip.route.budget
          ? {
              ...activeTrip.route.budget,
              transport: alternative.estimatedCost,
              total:
                activeTrip.route.budget.total -
                (activeTrip.route.budget.transport ?? 0) +
                alternative.estimatedCost,
            }
          : activeTrip.route.budget,
      });
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className={styles.container}>
      <div className={styles.mapWrapper}>
        {/* Empty state — вне MapContainer чтобы Leaflet не конфликтовал */}
        {!hasRoutePoints && (
          <div className={styles.mapEmptyState}>
            <MapPin size={40} className={styles.mapEmptyIcon} />
            <h3 className={styles.mapEmptyTitle}>{t("mapViewExtra.noRouteTitle")}</h3>
            <p className={styles.mapEmptyText}>{t("mapViewExtra.noRouteText")}</p>
            <div className={styles.mapEmptyActions}>
              <button
                type="button"
                className={styles.mapEmptyButton}
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.location.href = '/dashboard/planner';
                  }
                }}
              >
                {t("mapViewExtra.openPlanner")}
              </button>
              <button
                type="button"
                className={styles.mapEmptyButtonSecondary}
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.location.href = '/dashboard/chat';
                  }
                }}
              >
                {t("mapViewExtra.goToChat")}
              </button>
            </div>
          </div>
        )}

        <MapContainer
          center={center}
          zoom={hasRoutePoints ? 8 : 7}
          scrollWheelZoom={true}
          className={styles.mapContainer}
        >
          <MapController center={center} zoom={hasRoutePoints ? 8 : 7} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Fly to focused point */}
          {focusedPointIdx !== null && orderedRoutePoints[focusedPointIdx] && (
            <FlyToPoint
              key={focusedPointIdx}
              coords={orderedRoutePoints[focusedPointIdx].coordinates}
            />
          )}

          {/* Fly to place linked from Planner "Show on map" */}
          {flyTarget && (
            <FlyToPoint key={`${flyTarget[0]}-${flyTarget[1]}`} coords={flyTarget} />
          )}

          {/* Numbered markers */}
          {orderedRoutePoints.map((point, idx) => (
            <Marker
              key={point.id}
              position={point.coordinates}
              icon={createNumberedIcon(idx + 1, ROUTE_COLORS[idx % ROUTE_COLORS.length], point.name)}
              ref={(ref) => { markerRefs.current[idx] = ref; }}
            >
              <Popup>
                <div className={styles.popupContent}>
                  <h4 className={styles.popupTitle}>{point.name}</h4>
                  <p className={styles.popupDescription}>{point.description}</p>
                  <div className={styles.popupMeta}>
                    <span>{point.estimatedTime}</span>
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Route polyline — реальный маршрут по дорогам или прямые линии как fallback */}
          {hasRoutePoints && routePositions.length > 1 && roadRouteAlternatives.length > 1 && !hasChosenRouteAlternative && (
            roadRouteAlternatives.map((alternative) => {
              const isSelected = alternative.id === selectedRouteAlternativeId;
              return (
                <Polyline
                  key={alternative.id}
                  positions={alternative.geometry}
                  color={alternative.color}
                  weight={isSelected ? 7 : 4}
                  opacity={isSelected ? 1 : 0.35}
                />
              );
            })
          )}

          {hasRoutePoints && routePositions.length > 1 && (roadRouteAlternatives.length <= 1 || hasChosenRouteAlternative) && (
            roadRouteInfo?.instructions.some((instruction) => instruction.geometry.length > 1) ? (
              roadRouteInfo.instructions
                .filter((instruction) => instruction.geometry.length > 1)
                .map((instruction, idx) => (
                  <Polyline
                    key={`${instruction.type}-${instruction.mode ?? "route"}-${idx}`}
                    positions={instruction.geometry}
                    color={getRouteInstructionColor(instruction, brandColor)}
                    weight={instruction.type === "walk" ? 3 : instruction.type === "drive" ? 6 : 5}
                    opacity={instruction.type === "walk" ? 0.75 : 1}
                    dashArray={instruction.type === "walk" ? "6 6" : undefined}
                  />
                ))
            ) : roadRouteGeometry && roadRouteGeometry.length > 1 ? (
              <Polyline
                positions={roadRouteGeometry}
                color={transportMode === "driving" ? brandColor : ROUTE_MODE_COLORS.bus}
                weight={transportMode === "driving" ? 6 : 5}
                opacity={1}
                dashArray={transportMode === "transit" ? "10 8" : undefined}
              />
            ) : (
              <Polyline
                positions={routePositions}
                color={transportMode === "driving" ? brandColor : ROUTE_MODE_COLORS.bus}
                weight={transportMode === "driving" ? 6 : 5}
                opacity={0.75}
                dashArray="10 6"
              />
            )
          )}

          {/* Per-member transport routes */}
          {userRoutes
            .filter((r) => r.routeGeometry && r.routeGeometry.length > 1)
            .map((r, idx) => (
              <Polyline
                key={r.userId}
                positions={r.routeGeometry!}
                color={ROUTE_COLORS[(idx + 1) % ROUTE_COLORS.length]}
                weight={2}
                opacity={0.6}
                dashArray="6 4"
              />
            ))}

          {/* Live participant locations */}
          {(activeTrip?.liveLocations ?? []).map((loc, idx) => (
            <Marker
              key={loc.userId}
              position={[loc.lat, loc.lng]}
              icon={createLiveUserIcon(loc.userName, ROUTE_COLORS[(idx + 3) % ROUTE_COLORS.length])}
            >
              <Popup>
                <div className={styles.popupContent}>
                  <h4 className={styles.popupTitle}>{loc.userName}</h4>
                  <p className={styles.popupDescription}>{t("mapViewExtra.onlineNow")}</p>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>

        {/* ── Mobile back button ── */}
        {isMobile && (
          <button
            type="button"
            className={styles.mobileBackButton}
            onClick={() => router.back()}
            aria-label={t("map.goBack", "Назад")}
          >
            <ChevronLeft size={20} />
            <span className={styles.mobileBackLabel}>{t("map.goBack", "Назад")}</span>
          </button>
        )}

        {/* ── Top-right overlay ── */}
        <div className={styles.routeSidebar}>
          {/* Мобильная кнопка открытия меню — только когда есть маршрут */}
          {hasRoutePoints && !routeMenuOpen && (
            <button
              type="button"
              className={styles.mobileMenuButton}
              onClick={() => setRouteMenuOpen(true)}
              aria-label="Открыть меню маршрута"
            >
              <Navigation size={18} />
            </button>
          )}

          {hasRoutePoints && (
            <>
            <button
              type="button"
              className={styles.routeMenuButton}
              onClick={() => setRouteMenuOpen((v) => !v)}
              aria-expanded={routeMenuOpen}
              aria-controls="map-route-menu"
              title={t("mapViewExtra.routeTitle")}
            >
              <span className={styles.routeMenuIcon}>
                <Navigation size={18} />
              </span>
              <span className={styles.routeMenuText}>
                <strong>{t("mapViewExtra.routeTitle")}</strong>
                <span>
                  {transportMode === "transit" && roadRouteInfo
                    ? `${t("map.scheduleBasedRoute")} · ${formatDistance(roadRouteInfo.distance)}`
                    : roadRouteInfo
                      ? `${formatDistance(roadRouteInfo.distance)} · ${formatDuration(roadRouteInfo.duration)}`
                      : `${orderedRoutePoints.length} точек`}
                </span>
              </span>
              {routeMenuOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

          <AnimatePresence>
            {routeMenuOpen && (
              <>
                {/* Overlay для мобильных */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className={styles.mobileOverlay}
                  onClick={() => setRouteMenuOpen(false)}
                />
                <motion.div
                  id="map-route-menu"
                  initial={{ opacity: 0, x: isMobile ? "100%" : 0, y: isMobile ? 0 : -8, scale: isMobile ? 1 : 0.98 }}
                  animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: isMobile ? "100%" : 0, y: isMobile ? 0 : -8, scale: isMobile ? 1 : 0.98 }}
                  transition={{ type: isMobile ? "spring" : "tween", damping: 25, stiffness: 200, duration: isMobile ? undefined : 0.16 }}
                  className={styles.routesCard}
                >
                  {/* Кнопка закрытия для мобильных */}
                  <button
                    type="button"
                    className={styles.mobileCloseButton}
                    onClick={() => setRouteMenuOpen(false)}
                    aria-label="Закрыть"
                  >
                    <X size={20} />
                  </button>

                  <div className={styles.routesList}>
                {/* Тумблер режима транспорта */}
                {hasRoutePoints && (
                  <div className={styles.transportToggle}>
                    <button
                      type="button"
                      className={cn(styles.transportBtn, transportMode === "driving" && styles.transportBtnActive)}
                      onClick={() => setTransportMode("driving")}
                      title={t("map.auto")}
                      aria-label={t("map.auto")}
                    >
                      <Car size={16} />
                      <span>{t("map.car")}</span>
                    </button>
                    <button
                      type="button"
                      className={cn(styles.transportBtn, transportMode === "transit" && styles.transportBtnActive)}
                      onClick={() => setTransportMode("transit")}
                      title={t("map.publicTransport")}
                      aria-label={t("map.publicTransport")}
                    >
                      <Bus size={16} />
                      <span>{t("map.publicTransport")}</span>
                    </button>
                  </div>
                )}

                {hasRoutePoints ? (
                  <div className={styles.routeInfo}>
                    {isLoadingRoadRoute && (
                      <div className={styles.routeLoadingHint}>{t("mapViewExtra.buildingRoute")}</div>
                    )}
                    {roadRouteInfo && !isLoadingRoadRoute && (
                      <div className={styles.roadRouteStats}>
                        {transportMode === "transit" ? (
                          <>
                            <span>{t("map.scheduleBasedRoute")}</span>
                            <span>·</span>
                            <span>{t("map.routeGeometryUnavailable")}</span>
                          </>
                        ) : (
                          <>
                            <span>{formatDistance(roadRouteInfo.distance)}</span>
                            <span>·</span>
                            <span>{formatDuration(roadRouteInfo.duration)}</span>
                          </>
                        )}
                      </div>
                    )}
                    {transportMode === "transit" && !isLoadingRoadRoute && (
                      <div className={styles.publicTransportPanel}>
                        <div className={styles.publicTransportHeader}>
                          <strong>{t("map.yandexSchedules")}</strong>
                          <span>{t("map.scheduleBasedRoute")}</span>
                        </div>
                        {publicTransportOptions.length > 0 ? (
                          publicTransportOptions.slice(0, 5).map((option) => {
                            const Icon = transportIcon(option.transportType);
                            return (
                              <div key={option.id} className={styles.publicTransportCard}>
                                <div className={styles.publicTransportIcon}>
                                  <Icon size={16} />
                                </div>
                                <div className={styles.publicTransportBody}>
                                  <div className={styles.publicTransportTitle}>{option.title}</div>
                                  <div className={styles.publicTransportMeta}>
                                    {option.carrier && <span>{t("map.carrier")}: {option.carrier}</span>}
                                    {option.number && <span>№ {option.number}</span>}
                                  </div>
                                  <div className={styles.publicTransportTimes}>
                                    <span>{t("map.departure")}: {formatScheduleTime(option.departureTime)}</span>
                                    <span>{t("map.arrival")}: {formatScheduleTime(option.arrivalTime)}</span>
                                    <span>
                                      <Clock size={12} />
                                      {t("map.duration")}: {option.durationMinutes} {t("map.minutesShort")}
                                    </span>
                                  </div>
                                  {option.price != null && (
                                    <div className={styles.publicTransportPrice}>
                                      {option.price} {option.currency}
                                    </div>
                                  )}
                                  <div className={styles.publicTransportFooter}>
                                    <span>{t("map.yandexSchedules")}</span>
                                    {option.sourceUrl ? (
                                      <a className={styles.publicTransportAction} href={option.sourceUrl} target="_blank" rel="noreferrer">
                                        {t("map.openSchedule")}
                                      </a>
                                    ) : (
                                      <button type="button" className={styles.publicTransportAction} disabled>
                                        {t("map.availableWithOurHelp")}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className={styles.publicTransportEmpty}>
                            {publicTransportUnavailableText}
                          </div>
                        )}
                      </div>
                    )}
                    {roadRouteAlternatives.length > 1 && !hasChosenRouteAlternative && (
                      <div className={styles.routeAlternatives}>
                        {roadRouteAlternatives.map((alternative, idx) => {
                          const isSelected = alternative.id === selectedRouteAlternativeId;
                          return (
                            <div
                              key={alternative.id}
                              className={cn(styles.routeAlternativeCard, isSelected && styles.routeAlternativeCardActive)}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedRouteAlternativeId(alternative.id)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  setSelectedRouteAlternativeId(alternative.id);
                                }
                              }}
                            >
                              <div className={styles.routeAlternativeHeader}>
                                <span
                                  className={styles.routeAlternativeSwatch}
                                  style={{ background: alternative.color }}
                                />
                                <strong>{t("map.routeAlternative", { letter: String.fromCharCode(65 + idx) })}</strong>
                              </div>
                              <div className={styles.routeAlternativeMeta}>
                                <span>{formatDistance(alternative.distance)}</span>
                                <span>В·</span>
                                <span>{formatDuration(alternative.duration)}</span>
                                <span>В·</span>
                                <span>{alternative.estimatedCost} BYN</span>
                              </div>
                              <button
                                type="button"
                                className={styles.useRouteButton}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleUseRouteAlternative(alternative);
                                }}
                              >
                                {t("map.useThisRoute")}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {transportMode === "transit" && roadRouteInfo?.instructions.length ? (
                      <div className={styles.routeInstructions}>
                        <div className={styles.routeInstructionsTitle}>{t("map.directions")}</div>
                        {roadRouteInfo.instructions.slice(0, 8).map((instruction, idx) => (
                          <div key={`${instruction.type}-${instruction.mode ?? "route"}-${idx}`} className={styles.routeInstructionItem}>
                            <span
                              className={styles.routeInstructionBadge}
                              style={{ background: getRouteInstructionColor(instruction, brandColor) }}
                            >
                              {idx + 1}
                            </span>
                            <div className={styles.routeInstructionBody}>
                              <div className={styles.routeInstructionName}>{getInstructionTitle(instruction)}</div>
                              {(instruction.from || instruction.to) && (
                                <div className={styles.routeInstructionPlaces}>
                                  {instruction.from && <span>{instruction.from}</span>}
                                  {instruction.from && instruction.to && <span>→</span>}
                                  {instruction.to && <span>{instruction.to}</span>}
                                </div>
                              )}
                              <div className={styles.routeInstructionMeta}>
                                <span>{formatDistance(instruction.distance)}</span>
                                <span>В·</span>
                                <span>{formatDuration(instruction.duration)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <div className={styles.routePointsList}>
                      {orderedRoutePoints.map((point, idx) => (
                        <div
                          key={point.id}
                          className={cn(styles.routePointItem, focusedPointIdx === idx && styles.routePointItemActive)}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setFocusedPointIdx(idx);
                            if (isMobile) setRouteMenuOpen(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              setFocusedPointIdx(idx);
                              if (isMobile) setRouteMenuOpen(false);
                            }
                          }}
                        >
                          <span
                            className={styles.routePointNumber}
                            style={{ background: ROUTE_COLORS[idx % ROUTE_COLORS.length] }}
                          >
                            {idx + 1}
                          </span>
                          <span className={styles.routePointName}>{point.name}</span>
                          <MapPin size={12} className={styles.routePointPin} style={{ color: ROUTE_COLORS[idx % ROUTE_COLORS.length] }} />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className={styles.emptyRouteMessage}>
                    <p>{t("mapViewExtra.routeNotYet")}</p>
                    <p className={styles.emptyRouteHint}>{t("map.createRoute")}</p>
                  </div>
                )}
              </div>
              </motion.div>
            </>
            )}
          </AnimatePresence>
            </>
          )}
        </div>

        {/* ── Bottom-left overlay ── */}
        <div className={styles.overlayBottomLeft}>
          {/* Кнопка открытия панели маршрутов участников — только если есть участники */}
          {hasGroupMembers && (
            <button
              type="button"
              className={styles.chatButton}
              onClick={() => setShowRoutePanel(true)}
              title={t("mapViewExtra.memberRoutesTitle")}
            >
              <Users size={18} />
              <span>{t("mapViewExtra.memberRoutes")}</span>
            </button>
          )}

          {/* Group chat button */}
          {hasGroupMembers && (
            <button
              type="button"
              className={styles.chatButton}
              onClick={() => {
                const q = activeTrip?.id ? `?trip=${activeTrip.id}` : "";
                router.push(`/dashboard/groups${q}`);
              }}
              title={t("mapViewExtra.groupChatBtn")}
            >
              <MessageSquare size={18} />
              <span>{t("mapViewExtra.groupChatBtn")}</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Route panel (участники) ── */}
      <AnimatePresence>
        {showRoutePanel && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={styles.overlay}
              onClick={() => setShowRoutePanel(false)}
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={styles.routePanel}
            >
              <div className={styles.panelHeader}>
                <div>
                  <h2>{t("mapViewExtra.memberRoutesTitle")}</h2>
                  <p className={styles.panelSubtitle}>
                    {t("mapExtra.memberRoutesSubtitle")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRoutePanel(false)}
                  className={styles.closeButton}
                  aria-label={t("common.close")}
                  title={t("common.close")}
                >
                  <X size={20} />
                </button>
              </div>

              <div className={styles.panelContent}>
                {userRoutes.length === 0 ? (
                  <p style={{ color: "var(--c-text-subtle)", fontSize: "0.875rem" }}>
                    Нет участников. Пригласите друзей в группу.
                  </p>
                ) : (
                  userRoutes.map((r, idx) => (
                    <div key={r.userId} className={styles.routeCard}>
                      <div className={styles.routeHeader}>
                        <div className={styles.userInfo}>
                          <Avatar
                            src={r.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${r.userId}`}
                            name={r.name}
                            alt={r.name}
                            size="lg"
                          />
                          <div>
                            <h3>{r.name}</h3>
                            <div
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: "50%",
                                background: ROUTE_COLORS[idx % ROUTE_COLORS.length],
                                display: "inline-block",
                                marginRight: 4,
                              }}
                            />
                            <span className={styles.userEmail}>
                              {r.routeGeometry ? t("mapExtra.routeBuilt") : t("mapExtra.routeNotSet")}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className={styles.routeForm}>
                        <div className={styles.formGroup}>
                          <label htmlFor={`dep-${r.userId}`}>{t("mapViewExtra.departure")}</label>
                          <select
                            id={`dep-${r.userId}`}
                            value={r.departureCity}
                            onChange={(e) =>
                              handleCityChange(r.userId, "departureCity", e.target.value)
                            }
                            disabled={isCalculating}
                          >
                            {BELARUS_CITIES.map((city) => (
                              <option key={city} value={city}>{city}</option>
                            ))}
                          </select>
                        </div>

                        <div className={styles.formGroup}>
                          <label htmlFor={`arr-${r.userId}`}>{t("mapViewExtra.arrival")}</label>
                          <select
                            id={`arr-${r.userId}`}
                            value={r.arrivalCity}
                            onChange={(e) =>
                              handleCityChange(r.userId, "arrivalCity", e.target.value)
                            }
                            disabled={isCalculating}
                          >
                            {BELARUS_CITIES.map((city) => (
                              <option key={city} value={city}>{city}</option>
                            ))}
                          </select>
                        </div>

                        <div className={styles.costDisplay}>
                          <div className={styles.costDisplayRow}>
                            <span>{t("mapViewExtra.transportCost")}</span>
                            <span>{r.transportCost} BYN</span>
                          </div>
                          {r.distance != null && (
                            <div className={styles.routeStats}>
                              <div>{t("mapExtra.distance")} {formatDistance(r.distance)}</div>
                              {r.duration != null && (
                                <div>{t("mapExtra.travelTime")} {formatDuration(r.duration)}</div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className={styles.panelFooter}>
                <Button className={styles.saveButton} onClick={() => setShowRoutePanel(false)}>
                  Готово
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
