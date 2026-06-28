"use client";

import { usePathname } from "next/navigation";
import { getTripSectionFromPath } from "@/lib/tripAlesyaContext";
import { stripLocaleFromPath } from "@/i18n/locales";
import { TripPageSkeleton } from "./TripPageSkeletons";

function tripIdFromPath(pathname: string): string | null {
  const path = stripLocaleFromPath(pathname);
  const match = path.match(/^\/dashboard\/trip\/([^/]+)/);
  return match?.[1] ?? null;
}

export function TripPageSkeletonLoader() {
  const pathname = usePathname();
  const tripId = tripIdFromPath(pathname);

  if (!tripId) {
    return <TripPageSkeleton section="chat" />;
  }

  const section = getTripSectionFromPath(pathname, tripId);
  return <TripPageSkeleton section={section} />;
}
