"use client";

import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { SafeImage, type SafeImageProps } from "@/components/ui";
import {
  catalogPhotoApiUrl,
  isStoredCatalogPhotoRef,
  loadCatalogPhotoObjectUrl,
  peekCatalogPhotoObjectUrl,
  resolveCatalogImageSrc,
} from "@/lib/catalogPhoto";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";

type CatalogImageProps = Omit<SafeImageProps, "src" | "alt"> & {
  place: Pick<CatalogLocation, "id" | "image" | "name" | "category" | "hasStoredPhoto">;
  alt: string;
  fallback?: SafeImageProps["fallback"];
};

export function CatalogImage({ place, alt, fallback, iconSize = 28, ...props }: CatalogImageProps & { iconSize?: number }) {
  const usesStoredPhoto =
    Boolean(place.hasStoredPhoto) || isStoredCatalogPhotoRef(place.image, place.id);

  const [src, setSrc] = useState(() => {
    if (usesStoredPhoto) {
      return peekCatalogPhotoObjectUrl(place.id) ?? catalogPhotoApiUrl(place.id);
    }
    return resolveCatalogImageSrc(place) || "";
  });

  useEffect(() => {
    if (!usesStoredPhoto) {
      setSrc(resolveCatalogImageSrc(place) || "");
      return;
    }

    const cached = peekCatalogPhotoObjectUrl(place.id);
    if (cached) {
      setSrc(cached);
      return;
    }

    let cancelled = false;
    void loadCatalogPhotoObjectUrl(place.id).then((next) => {
      if (!cancelled) setSrc(next);
    });
    return () => {
      cancelled = true;
    };
  }, [place, usesStoredPhoto]);

  return (
    <SafeImage
      src={src}
      alt={alt}
      fallback={fallback ?? <MapPin size={iconSize} aria-hidden />}
      {...props}
    />
  );
}
