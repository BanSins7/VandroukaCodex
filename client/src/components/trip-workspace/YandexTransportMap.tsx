"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { buildYandexMapsDirectionsUrl } from "@/lib/yandexMapsRoute";
import styles from "./YandexTransportMap.module.scss";

declare global {
  interface Window {
    ymaps: YmapsGlobal | undefined;
  }
}

interface YmapsGlobal {
  ready: (cb: () => void) => void;
  Map: new (id: string, options: YmapsMapOptions) => YmapsMap;
  Placemark: new (
    coordinates: [number, number],
    properties?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => YmapsGeoObject;
  Polyline: new (
    coordinates: [number, number][],
    properties?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => YmapsGeoObject;
  route: (
    points: (string | number[] | YmapsRoutePoint)[],
    params: YmapsRouteParams,
  ) => Promise<YmapsMultiRoute>;
  geocode: (
    request: string | number[] | { type: string; boundedBy: [[number, number], [number, number]] },
    options?: { results?: number; kind?: string },
  ) => Promise<unknown>;
  multiRouter: {
    MultiRoute: new (
      model: YmapsMultiRouteModel,
      options?: Record<string, unknown>,
    ) => YmapsMultiRoute;
  };
  geoQuery: (obj: YmapsMap | YmapsGeoObjectCollection) => YmapsGeoQuery;
}

interface YmapsMapOptions {
  center: [number, number];
  zoom: number;
  controls?: string[];
}

interface YmapsMap {
  geoObjects: YmapsGeoObjectCollection;
  destroy: () => void;
  setCenter: (center: [number, number], zoom?: number) => void;
  setBounds: (bounds: [[number, number], [number, number]], options?: { checkZoomRange?: boolean; duration?: number }) => void;
  container: HTMLElement;
}

interface YmapsGeoObjectCollection {
  add: (obj: YmapsGeoObject) => void;
  remove: (obj: YmapsGeoObject) => void;
  removeAll: () => void;
  each: (cb: (obj: YmapsGeoObject) => void) => void;
}

interface YmapsGeoObject {
  events?: { once?: (ev: string, cb: () => void) => void };
  options?: { set: (key: string, value: unknown) => void };
}

interface YmapsRoutePoint {
  type: "viaPoint" | "wayPoint";
  point: string | [number, number];
}

interface YmapsRouteParams {
  multiRoute?: boolean;
  routingMode?: "auto" | "masstransit" | "pedestrian";
  mapStateAutoApply?: boolean;
  avoidTrafficJams?: boolean;
  reverseGeocoding?: boolean;
  viaIndexes?: number[];
  zoomMargin?: number | number[];
}

interface YmapsMultiRoute extends YmapsGeoObject {
  getRoutes: () => YmapsGeoObjectCollection;
  getWayPoints: () => YmapsGeoObjectCollection;
  getActiveRoute: () => YmapsGeoObject | null;
  setActiveRoute: (route: YmapsGeoObject | null) => void;
  model: { destroy: () => void };
}

interface YmapsMultiRouteModel {
  referencePoints: (string | number[] | YmapsRoutePoint)[];
  params: YmapsRouteParams;
}

interface YmapsGeoQuery {
  addToMap: (map: YmapsMap) => void;
}

interface YmapsGeometry {
  destroy: () => void;
}

// ── constants ────────────────────────────────────────────────────────────

const YANDEX_API_SRC = "https://api-maps.yandex.ru/2.1/";
const LOAD_TIMEOUT_MS = 10000;
const MAP_CONTAINER_ID_PREFIX = "yandex-transport-map-";
let uidCounter = 0;

// ── module-level Yandex API loader singleton ──────────────────────────────
// Survives StrictMode dev double-mounts + component remounts + hot reloads.
// Promise resolves to `true` on success, `false` on failure (→ iframe fallback).

type LoadState =
  | { status: "idle" }
  | { status: "loading"; promise: Promise<boolean> }
  | { status: "loaded" }
  | { status: "failed" };

let loadState: LoadState = { status: "idle" };

function loadYandexApi(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);

  // Already loaded globally (e.g., by another component instance, or hot reload
  // preserved window.ymaps).
  if (window.ymaps) {
    loadState = { status: "loaded" };
    return new Promise((resolve) => {
      window.ymaps!.ready(() => resolve(true));
    });
  }

  // Already loading → return the same promise.
  if (loadState.status === "loading") return loadState.promise;

  // Already succeeded earlier (shouldn't happen without window.ymaps, but guard).
  if (loadState.status === "loaded") return Promise.resolve(true);
  if (loadState.status === "failed") return Promise.resolve(false);

  // Look for an existing script tag injected before (by another mount).
  const existing = document.querySelector<HTMLScriptElement>(
    "script[data-yandex-maps]",
  );
  if (existing && window.ymaps) {
    loadState = { status: "loaded" };
    return new Promise((resolve) => {
      window.ymaps!.ready(() => resolve(true));
    });
  }

  const key = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY?.trim();
  if (!key) {
    loadState = { status: "failed" };
    return Promise.resolve(false);
  }

  const promise = new Promise<boolean>((resolve) => {
    let settled = false;

    const tag = document.createElement("script");
    tag.type = "text/javascript";
    tag.src = `${YANDEX_API_SRC}?apikey=${encodeURIComponent(key)}&lang=ru_RU`;
    tag.dataset["yandexMaps"] = "1";
    tag.async = true;

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (tag.parentNode) tag.parentNode.removeChild(tag);
      loadState = { status: "failed" };
      resolve(false);
    }, LOAD_TIMEOUT_MS);

    tag.onload = () => {
      clearTimeout(timeout);
      if (settled) return;
      if (!window.ymaps) {
        settled = true;
        loadState = { status: "failed" };
        resolve(false);
        return;
      }
      // "api is already enabled" warning may log here but `ymaps.ready()` still
      // resolves with the cached namespace. Treat as success.
      window.ymaps.ready(() => {
        if (settled) return;
        settled = true;
        loadState = { status: "loaded" };
        resolve(true);
      });
    };

    tag.onerror = () => {
      clearTimeout(timeout);
      if (settled) return;
      settled = true;
      if (tag.parentNode) tag.parentNode.removeChild(tag);
      loadState = { status: "failed" };
      resolve(false);
    };

    document.head.appendChild(tag);
  });

  loadState = { status: "loading", promise };
  return promise;
}

// ── helpers ──────────────────────────────────────────────────────────────

interface StopDef {
  coordinates: [number, number];
  name: string;
}

export type YandexRoutingMode = "auto" | "masstransit" | "pedestrian";

export interface YandexTransportMapProps {
  stops: StopDef[];
  routingMode: YandexRoutingMode;
  className?: string;
}

function mapRoutingMode(mode: YandexRoutingMode): "auto" | "masstransit" | "pedestrian" {
  return mode;
}

function yandexRouteKey(stops: StopDef[], routingMode: YandexRoutingMode): string {
  const pts = stops.map((s) => `${s.coordinates[0]},${s.coordinates[1]}`).join("~");
  return `${pts}::${routingMode}`;
}

function coordinatesToReferencePoints(stops: StopDef[]): (number[] | YmapsRoutePoint)[] {
  // Yandex expects coordinate arrays [lat, lng] (NOT "lat,lng" strings,
  // which get interpreted as addresses and geocoded). Use wayPoint for
  // all stops so each gets a numbered placemark matching the destinations
  // panel; viaPoint is silent pass-through (wrong for tourist stops).
  return stops.map((stop) => ({
    type: "wayPoint",
    point: [stop.coordinates[0], stop.coordinates[1]],
  } as YmapsRoutePoint));
}

function buildIframeUrl(stops: StopDef[], routingMode: YandexRoutingMode): string | null {
  if (stops.length < 2) return null;
  const mode = routingMode === "masstransit" ? "mt" : routingMode === "pedestrian" ? "pd" : "auto";
  return buildYandexMapsDirectionsUrl(
    { lat: stops[0]!.coordinates[0], lng: stops[0]!.coordinates[1] },
    { lat: stops[stops.length - 1]!.coordinates[0], lng: stops[stops.length - 1]!.coordinates[1] },
    mode as "auto" | "mt" | "pd",
    stops.slice(1, -1).map((s) => ({
      lat: s.coordinates[0],
      lng: s.coordinates[1],
    })),
  );
}

// ── component ────────────────────────────────────────────────────────────

export function YandexTransportMap({ stops, routingMode, className }: YandexTransportMapProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerId] = useState(() => `${MAP_CONTAINER_ID_PREFIX}${++uidCounter}`);
  const mapRef = useRef<YmapsMap | null>(null);
  const multiRouteRef = useRef<YmapsMultiRoute | null>(null);
  const overviewObjectsRef = useRef<YmapsGeoObject[]>([]);
  const [useIframe, setUseIframe] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const routeKeyRef = useRef("");
  const mountAliveRef = useRef(true);

  const validStops = useMemo(
    () => stops.filter((stop) => {
      const [lat, lng] = stop.coordinates;
      return Number.isFinite(lat)
        && Number.isFinite(lng)
        && lat >= -90
        && lat <= 90
        && lng >= -180
        && lng <= 180;
    }),
    [stops],
  );

  // ── load Yandex Maps API (module-level singleton) ───────────────────────

  useEffect(() => {
    let cancelled = false;
    mountAliveRef.current = true;

    loadYandexApi().then((ok) => {
      if (cancelled || !mountAliveRef.current) return;
      if (ok) setMapReady(true);
      else setUseIframe(true);
    });

    return () => {
      cancelled = true;
      mountAliveRef.current = false;
    };
  }, []);

  // ── create / recreate map instance ──────────────────────────────────────

  const initMap = useCallback(() => {
    if (!mapReady || !containerRef.current || !window.ymaps) return;
    if (mapRef.current) {
      mapRef.current.destroy();
      mapRef.current = null;
    }

    try {
      const map = new window.ymaps.Map(containerId, {
        center: [53.9, 27.55],
        zoom: 7,
        controls: ["zoomControl", "fullscreenControl"],
      });
      mapRef.current = map;
    } catch (err) {
      console.error("[YandexTransportMap] map init failed:", err);
      setUseIframe(true);
    }
  }, [containerId, mapReady]);

  useEffect(() => {
    initMap();
  }, [initMap]);

  // Always draw every route point independently from Yandex router. Router
  // may reject because of key quota/referer or rural coverage; map must still
  // show complete ordered itinerary instead of becoming empty.
  useEffect(() => {
    const map = mapRef.current;
    const ymaps = window.ymaps;
    if (!mapReady || !map || !ymaps || validStops.length === 0) return;

    for (const object of overviewObjectsRef.current) map.geoObjects.remove(object);
    overviewObjectsRef.current = [];

    const line = new ymaps.Polyline(
      validStops.map((stop) => stop.coordinates),
      { hintContent: validStops.map((stop) => stop.name).join(" → ") },
      {
        strokeColor: "#4D7895",
        strokeWidth: 4,
        strokeOpacity: 0.48,
        strokeStyle: "shortdash",
      },
    );
    map.geoObjects.add(line);
    overviewObjectsRef.current.push(line);

    validStops.forEach((stop, index) => {
      const marker = new ymaps.Placemark(
        stop.coordinates,
        {
          iconContent: String(index + 1),
          hintContent: stop.name,
          balloonContentHeader: stop.name,
        },
        {
          preset: index === 0 ? "islands#darkBlueCircleIcon" : "islands#blueCircleIcon",
        },
      );
      map.geoObjects.add(marker);
      overviewObjectsRef.current.push(marker);
    });

    const lats = validStops.map((stop) => stop.coordinates[0]);
    const lngs = validStops.map((stop) => stop.coordinates[1]);
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ];
    if (validStops.length === 1) map.setCenter(validStops[0]!.coordinates, 12);
    else map.setBounds(bounds, { checkZoomRange: true, duration: 250 });

    return () => {
      if (!mapRef.current) return;
      for (const object of overviewObjectsRef.current) mapRef.current.geoObjects.remove(object);
      overviewObjectsRef.current = [];
    };
  }, [mapReady, validStops]);

  // ── build / replace route when stops or mode change ─────────────────────

  const buildRoute = useCallback(
    (mode: "auto" | "masstransit" | "pedestrian"): Promise<YmapsMultiRoute> => {
      return window.ymaps!.route(
        coordinatesToReferencePoints(validStops),
        {
          multiRoute: true,
          routingMode: mode,
          mapStateAutoApply: true,
          reverseGeocoding: true,
        },
      );
    },
    [validStops],
  );

  useEffect(() => {
    if (!mapReady || !window.ymaps || !mapRef.current || validStops.length < 2) {
      routeKeyRef.current = "";
      return;
    }

    const key = yandexRouteKey(validStops, routingMode);
    if (key === routeKeyRef.current) return;
    routeKeyRef.current = key;

    const prev = multiRouteRef.current;
    if (prev) {
      prev.model?.destroy?.();
      mapRef.current.geoObjects.remove(prev as unknown as YmapsGeoObject);
      multiRouteRef.current = null;
    }

    const attachRoute = (multiRoute: YmapsMultiRoute) => {
      if (!mapRef.current || !mountAliveRef.current) {
        multiRoute.model?.destroy?.();
        return false;
      }
      if (routeKeyRef.current !== key) {
        multiRoute.model?.destroy?.();
        return false;
      }
      multiRouteRef.current = multiRoute;
      // Ensure auto-fit (the param flag is unreliable across builds).
      try {
        multiRoute.options?.set?.("mapStateAutoApply", true);
      } catch {
        // options may be undefined on MultiRoute guards; ignore.
      }
      mapRef.current!.geoObjects.add(multiRoute as unknown as YmapsGeoObject);
      // Recover from earlier fallback if this route resolves successfully.
      setUseIframe((cur) => (cur ? false : cur));

      // Force-fit map bounds to the route so it's never invisible off-screen.
      try {
        const bounds = (multiRoute as unknown as { getBounds?: () => [[number, number], [number, number]] }).getBounds?.();
        if (bounds && mapRef.current) {
          mapRef.current!.setBounds(bounds, { checkZoomRange: true });
        }
      } catch {
        // MultiRoute.getBounds may not exist on all builds — auto-fit will fall back.
      }
      return true;
    };

    const preferredMode = mapRoutingMode(routingMode);

    buildRoute(preferredMode)
      .then((multiRoute) => {
        console.log("[YandexTransportMap] route resolved (mode=" + preferredMode + ")");
        attachRoute(multiRoute);
      })
      .catch((err) => {
        // Diagnostic: stringify the rejection to learn what Yandex actually says.
        const detail =
          err && typeof err === "object"
            ? "message=" + (err && (err as { message?: string }).message)
              + " code=" + (err && (err as { code?: unknown }).code)
              + " keys=" + Object.keys(err || {}).join(",")
            : String(err);
        console.warn(`[YandexTransportMap] route("${preferredMode}") rejected (will retry auto): ${detail}`);

        // Extra diagnostic — try ymaps.geocode as a smoke test.
        // If geocode works but route doesn't, referer is fine and the issue
        // is route-specific (quota, area coverage, etc).
        if (window.ymaps && typeof window.ymaps.geocode === "function" && validStops.length > 0) {
          const probe = validStops[0];
          window.ymaps.geocode(probe.coordinates, { results: 1 })
            .then((res: unknown) => {
              console.log("[YandexTransportMap] geocode smoke test OK (referer is valid):", res);
            })
            .catch(() => {
              // Geocode smoke test failed — referer/API key restricted (expected in dev).
              // Not actionable; route fallback will handle it.
            });
        }

        if (preferredMode === "auto") {
          // Already auto — give up and show fallback card.
          setUseIframe(true);
          return;
        }
        buildRoute("auto")
          .then((multiRoute) => {
            if (!attachRoute(multiRoute)) return;
            console.log("[YandexTransportMap] route(\"auto\") retry resolved");
          })
          .catch((err2) => {
            // Auto mode also rejected — show fallback card with external link.
            // Yandex often returns empty {} for rural POI pairs or quota/referer
            // restrictions on the API key, so this is expected for many routes.
            const detail2 =
              err2 && typeof err2 === "object"
                ? "message=" + (err2 as { message?: string }).message
                  + " code=" + (err2 as { code?: unknown }).code
                : String(err2);
            console.warn(`[YandexTransportMap] route("auto") retry also rejected (showing fallback): ${detail2}`);
            setUseIframe(true);
          });
      });
  }, [validStops, routingMode, mapReady, buildRoute]);

  // ── iframe URL ──────────────────────────────────────────────────────────

  const iframeUrl = useMemo<string | null>(() => {
    if (!useIframe || validStops.length < 2) return null;
    return buildIframeUrl(validStops, routingMode);
  }, [useIframe, validStops, routingMode]);

  // ── cleanup ─────────────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      mountAliveRef.current = false;
      const route = multiRouteRef.current;
      if (route) {
        route.model?.destroy?.();
        if (mapRef.current) {
          mapRef.current.geoObjects.remove(route as unknown as YmapsGeoObject);
        }
      }
      if (mapRef.current) {
        for (const object of overviewObjectsRef.current) mapRef.current.geoObjects.remove(object);
        overviewObjectsRef.current = [];
      }
      if (mapRef.current) {
        mapRef.current.destroy();
        mapRef.current = null;
      }
    };
  }, []);

  // ── render ──────────────────────────────────────────────────────────────

  const showFallback = useIframe && validStops.length >= 2 && !!iframeUrl;

  return (
    <div className={`${styles.root} ${className ?? ""}`}>
      {/* Map remains visible during fallback: ordered markers + overview line
          still represent complete route even when routing backend rejects. */}
      <div
        ref={containerRef}
        id={containerId}
        className={styles.mapContainer}
      />
      {!mapReady && !showFallback ? (
        <div className={styles.loading}>{t("common.loading")}</div>
      ) : null}
      {showFallback ? (
        <div className={styles.fallback}>
          <ExternalLink size={28} aria-hidden />
          <strong>{t("onboarding.transportMapFallbackHint")}</strong>
          <a
            className={styles.fallbackLink}
            href={iframeUrl!}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={14} aria-hidden />
            {t("onboarding.transportOpenInYandex")}
          </a>
        </div>
      ) : null}
    </div>
  );
}
