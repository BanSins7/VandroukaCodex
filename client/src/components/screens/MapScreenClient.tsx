"use client";

import dynamic from "next/dynamic";
import { PageTransition } from "@/components/PageTransition";

const MapView = dynamic(
  () => import("@/components/MapView").then((m) => ({ default: m.MapView })),
  { ssr: false, loading: () => <div className="map-loading-placeholder">Загрузка карты…</div> }
);

export function MapScreenClient() {
  return (
    <PageTransition fullscreen>
      <MapView />
    </PageTransition>
  );
}
