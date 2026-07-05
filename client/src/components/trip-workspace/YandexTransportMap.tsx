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
  route: (
    points: (string | YmapsRoutePoint)[],
    params: YmapsRouteParams,
  ) => Promise<YmapsMultiRoute>;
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
}

interface YmapsMultiRoute extends YmapsGeoObject {
  getRoutes: () => YmapsGeoObjectCollection;
  getWayPoints: () => YmapsGeoObjectCollection;
  getActiveRoute: () => YmapsGeoObject | null;
  setActiveRoute: (route: YmapsGeoObject | null) => void;
  model: { destroy: () => void };
}

interface YmapsMultiRouteModel {
  referencePoints: (string | YmapsRoutePoint)[];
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

function coordinatesToReferencePoints(stops: StopDef[]): (string | YmapsRoutePoint)[] {
  return stops.map((stop, index) => {
    const point = `${stop.coordinates[0]},${stop.coordinates[1]}`;
    if (index === 0 || index === stops.length - 1) return point;
    return { type: "viaPoint", point } as YmapsRoutePoint;
  });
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
  const [useIframe, setUseIframe] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapInitFailed, setMapInitFailed] = useState(false);
  const routeKeyRef = useRef("");
  const mountAliveRef = useRef(true);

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
    } catch {
      setMapInitFailed(true);
      setUseIframe(true);
    }
  }, [containerId, mapReady]);

  useEffect(() => {
    initMap();
  }, [initMap]);

  // ── build / replace route when stops or mode change ─────────────────────

  useEffect(() => {
    if (!mapReady || !window.ymaps || !mapRef.current || stops.length < 2) {
      routeKeyRef.current = "";
      return;
    }

    const key = yandexRouteKey(stops, routingMode);
    if (key === routeKeyRef.current) return;
    routeKeyRef.current = key;

    const prev = multiRouteRef.current;
    if (prev) {
      prev.model?.destroy?.();
      mapRef.current.geoObjects.remove(prev as unknown as YmapsGeoObject);
      multiRouteRef.current = null;
    }

    window.ymaps
      .route(coordinatesToReferencePoints(stops), {
        multiRoute: true,
        routingMode: mapRoutingMode(routingMode),
        mapStateAutoApply: true,
      })
      .then((multiRoute) => {
        if (!mapRef.current || !mountAliveRef.current) {
          multiRoute.model?.destroy?.();
          return;
        }
        if (routeKeyRef.current !== key) {
          multiRoute.model?.destroy?.();
          return;
        }
        multiRouteRef.current = multiRoute;
        mapRef.current!.geoObjects.add(multiRoute as unknown as YmapsGeoObject);
      })
      .catch(() => {
        setUseIframe(true);
      });
  }, [stops, routingMode, mapReady]);

  // ── iframe URL ──────────────────────────────────────────────────────────

  const iframeUrl = useMemo<string | null>(() => {
    if (!useIframe || stops.length < 2) return null;
    return buildIframeUrl(stops, routingMode);
  }, [useIframe, stops, routingMode]);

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
        mapRef.current.destroy();
        mapRef.current = null;
      }
    };
  }, []);

  // ── render ──────────────────────────────────────────────────────────────

  const showFallback = useIframe && stops.length >= 2 && !!iframeUrl;

  return (
    <div className={`${styles.root} ${className ?? ""}`}>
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
      ) : !mapReady ? (
        <div className={styles.loading}>{t("common.loading")}</div>
      ) : (
        <div
          ref={containerRef}
          id={containerId}
          className={styles.mapContainer}
        />
      )}
    </div>
  );
}