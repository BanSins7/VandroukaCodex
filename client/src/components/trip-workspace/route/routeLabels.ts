/** Icons and labels of transport modes, stop tags and map providers. */
import { Banknote, BedDouble, Bus, Car, Footprints, Plane, Train, Utensils } from "lucide-react";
import type { TFunction } from "i18next";
import type { ExternalMapProvider } from "@/lib/externalMapLinks";
import type { RouteLegMode } from "@/types/tripRoute";

export function legModeIcon(mode: RouteLegMode) {
  switch (mode) {
    case "bus":
    case "transit":
      return Bus;
    case "train":
      return Train;
    case "flight":
      return Plane;
    case "walk":
      return Footprints;
    default:
      return Car;
  }
}

export function legModeLabel(mode: RouteLegMode, t: TFunction) {
  switch (mode) {
    case "bus":
      return t("tripWorkspace.route.bus");
    case "transit":
      return t("tripWorkspace.route.transit");
    case "train":
      return t("tripWorkspace.route.train");
    case "flight":
      return t("tripWorkspace.route.flight");
    case "walk":
      return t("tripWorkspace.route.walk");
    default:
      return t("tripWorkspace.route.drive");
  }
}

export function tagIcon(id: string) {
  if (id === "tickets") return Banknote;
  if (id === "accommodation") return BedDouble;
  if (id === "lunch" || id === "dinner" || id === "requires-user-choice") return Utensils;
  return null;
}

export const MAP_PROVIDER_OPTIONS: Array<{
  provider: ExternalMapProvider;
  labelKey: string;
}> = [
  { provider: "yandex", labelKey: "tripWorkspace.route.yandexMaps" },
];
