"use client";

import type { ImgHTMLAttributes } from "react";
import { useEffect, useState } from "react";
import {
  catalogPhotoApiUrl,
  isStoredCatalogPhotoRef,
  loadCatalogPhotoObjectUrl,
  peekCatalogPhotoObjectUrl,
  resolveCatalogImageSrc,
} from "@/lib/catalogPhoto";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";

type CatalogImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> & {
  place: Pick<CatalogLocation, "id" | "image" | "name" | "category" | "hasStoredPhoto">;
  alt: string;
};

export function CatalogImage({ place, alt, ...props }: CatalogImageProps) {
  const usesStoredPhoto = Boolean(place.hasStoredPhoto) || isStoredCatalogPhotoRef(place.image, place.id);
  const initial = usesStoredPhoto
    ? peekCatalogPhotoObjectUrl(place.id) ?? catalogPhotoApiUrl(place.id)
    : resolveCatalogImageSrc(place);
  const [src, setSrc] = useState(initial);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!usesStoredPhoto) {
      setSrc(resolveCatalogImageSrc(place));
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
    return () => { cancelled = true; };
  }, [place, usesStoredPhoto]);

  if (!src || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...props}
      src={src}
      alt={alt}
      onError={(event) => {
        props.onError?.(event);
        setFailed(true);
      }}
    />
  );
}
