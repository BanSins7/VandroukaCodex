import type { Metadata } from "next";
import { MapScreenClient } from "@/components/screens/MapScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/map",
  "Карта маршрута",
  "Интерактивная карта маршрута по Беларуси с точками интереса и навигацией"
);

export default function MapPage() {
  return <MapScreenClient />;
}
