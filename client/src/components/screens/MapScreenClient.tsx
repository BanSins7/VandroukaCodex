"use client";

import dynamic from "next/dynamic";
import { PageTransition } from "@/components/PageTransition";
import { Loader } from "@/components/ui";

const MapView = dynamic(
  () => import("@/components/MapView").then((m) => ({ default: m.MapView })),
  {
    ssr: false,
    loading: () => (
      <Loader className="map-loading-placeholder" fullPage ariaLabel="Загрузка карты" />
    ),
  }
);

export function MapScreenClient() {
  return (
    <PageTransition fullscreen>
      <MapView />
    </PageTransition>
  );
}
