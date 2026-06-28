import { getAttractionById, TOP_BELARUS_ATTRACTIONS } from "@/constants/attractions";
import type { Trip } from "@/store/tripsStore";
import { defaultTripCoverImage, resolvePlaceImage } from "./placeImageFallback";

export interface TripCardLocationSlide {
  id: string;
  name: string;
  image: string;
}

export interface TripLocationPreview {
  id: string;
  name: string;
  image?: string;
}

function findAttractionByName(name: string) {
  const lower = name.trim().toLowerCase();
  if (!lower) return undefined;

  return TOP_BELARUS_ATTRACTIONS.find(
    (attraction) =>
      attraction.name.toLowerCase() === lower ||
      attraction.nameEn.toLowerCase() === lower ||
      attraction.name.toLowerCase().includes(lower) ||
      lower.includes(attraction.name.toLowerCase()) ||
      lower.includes(attraction.nameEn.toLowerCase()),
  );
}

function parseRouteStop(raw: unknown): { placeId?: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const placeId =
    typeof record.placeId === "string"
      ? record.placeId
      : typeof record.id === "string"
        ? record.id
        : undefined;
  return placeId ? { placeId } : null;
}

function localizedAttractionName(
  attraction: { name: string; nameEn: string },
  locale: string,
): string {
  return locale.startsWith("en") ? attraction.nameEn || attraction.name : attraction.name;
}

export function getTripCardLocationSlides(
  trip: Trip,
  locale = "en",
): TripCardLocationSlide[] {
  const seen = new Set<string>();
  const slides: TripCardLocationSlide[] = [];

  const pushSlide = (input: {
    id: string;
    name: string;
    image?: string | null;
    category?: string | null;
  }) => {
    const name = input.name.trim();
    if (!name) return;

    const key = input.id.trim() || name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    slides.push({
      id: key,
      name,
      image: resolvePlaceImage({
        id: key,
        name,
        image: input.image,
        category: input.category,
      }),
    });
  };

  for (const preview of trip.locationPreviews ?? []) {
    pushSlide({
      id: preview.id,
      name: preview.name,
      image: preview.image,
    });
  }

  for (const rawStop of trip.creationState?.routePlanning?.selectedRouteStops ?? []) {
    const stop = parseRouteStop(rawStop);
    if (!stop?.placeId) continue;

    const attraction = getAttractionById(stop.placeId);
    if (!attraction) continue;

    pushSlide({
      id: attraction.id,
      name: localizedAttractionName(attraction, locale),
      image: attraction.image,
      category: attraction.category,
    });
  }

  for (const point of trip.route?.points ?? []) {
    const matched = findAttractionByName(point.name);
    pushSlide({
      id: matched?.id ?? point.name,
      name: point.name,
      image: matched?.image,
      category: matched?.category ?? point.category,
    });
  }

  for (const point of trip.routePoints ?? []) {
    const matched = findAttractionByName(point.name);
    pushSlide({
      id: matched?.id ?? point.id ?? point.name,
      name: point.name,
      image: matched?.image,
      category: matched?.category,
    });
  }

  return slides.slice(0, 8);
}

export function getTripCardCoverImage(trip: Trip, fallbackSeed: string): string {
  const slides = getTripCardLocationSlides(trip);
  if (slides.length > 0) return slides[0]!.image;
  return defaultTripCoverImage(fallbackSeed);
}
