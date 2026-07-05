"use client";

import { useEffect, useRef, useState, useCallback } from "react";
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerId] = useState(() => `${MAP_CONTAINER_ID_PREFIX}${++uidCounter}`);
  const mapRef = useRef<YmapsMap | null>(null);
  const multiRouteRef = useRef<YmapsMultiRoute | null>(null);
  const [useIframe, setUseIframe] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const apiKeyRef = useRef<string | null>(null);
  const routeKeyRef = useRef("");
  const scriptLoadedRef = useRef(false);
  const mountAliveRef = useRef(true);

  // ── read API key ────────────────────────────────────────────────────────

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY?.trim();
    apiKeyRef.current = key || null;
    if (!key) setUseIframe(true);
  }, []);

  // ── inject Yandex Maps API script ───────────────────────────────────────

  useEffect(() => {
    if (useIframe) return;
    if (scriptLoadedRef.current) return;

    const key = apiKeyRef.current;
    if (!key) return;

    const el = document.querySelector(`script[data-yandex-maps]`);
    if (el) {
      scriptLoadedRef.current = true;
      return;
    }

    const tag = document.createElement("script");
    tag.type = "text/javascript";
    tag.src = `${YANDEX_API_SRC}?apikey=${encodeURIComponent(key)}&lang=ru_RU`;
    tag.dataset["yandexMaps"] = "1";
    tag.async = true;

    const timeout = setTimeout(() => {
      if (!window.ymaps) setUseIframe(true);
    }, LOAD_TIMEOUT_MS);

    tag.onload = () => {
      clearTimeout(timeout);
      scriptLoadedRef.current = true;
      if (window.ymaps) {
        window.ymaps.ready(() => {
          if (!mountAliveRef.current) return;
          setMapReady(true);
        });
      } else {
        setUseIframe(true);
      }
    };

    tag.onerror = () => {
      clearTimeout(timeout);
      setUseIframe(true);
    };

    document.head.appendChild(tag);

    return () => {
      clearTimeout(timeout);
      if (tag.parentNode) tag.parentNode.removeChild(tag);
    };
  }, [useIframe]);

  // ── create / recreate map instance ──────────────────────────────────────

  const initMap = useCallback(() => {
    if (!mapReady || !containerRef.current || !window.ymaps) return;
    if (mapRef.current) mapRef.current.destroy();

    const map = new window.ymaps.Map(containerId, {
      center: [53.9, 27.55],
      zoom: 7,
      controls: ["zoomControl", "fullscreenControl"],
    });
    mapRef.current = map;
  }, [containerId, mapReady]);

  useEffect(() => {
    initMap();
  }, [initMap]);

  // ── build / replace route when stops or mode change ─────────────────────

  useEffect(() => {
    const key = yandexRouteKey(stops, routingMode);
    if (key === routeKeyRef.current) return;
    routeKeyRef.current = key;

    if (!window.ymaps || !mapRef.current || stops.length < 2) return;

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
  }, [stops, routingMode]);

  // ── iframe URL ──────────────────────────────────────────────────────────

  const iframeUrl = useRef<string | null>(null);
  if (useIframe && stops.length >= 2) {
    iframeUrl.current = buildIframeUrl(stops, routingMode);
  }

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

  return (
    <div className={`${styles.root} ${className ?? ""}`}>
      {useIframe && iframeUrl.current ? (
        <iframe
          className={styles.iframe}
          src={iframeUrl.current}
          title="Yandex Maps route"
          allow="geolocation"
          referrerPolicy="no-referrer"
        />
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