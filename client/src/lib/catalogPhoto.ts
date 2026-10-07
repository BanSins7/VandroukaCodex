import { getPublicApiBase } from "@/lib/backendUrl";

/** Stable API URL for a stored catalog WebP (browser HTTP cache + our memory cache). */
export function catalogPhotoApiUrl(catalogId: string): string {
  return `${getPublicApiBase()}/locations/catalog/${encodeURIComponent(catalogId)}/photo.webp`;
}

export function isStoredCatalogPhotoRef(image: string | undefined, catalogId: string): boolean {
  if (!image?.trim()) return false;
  if (image.includes("/photo.webp")) return true;
  return image.includes(encodeURIComponent(catalogId)) && image.includes("/locations/catalog/");
}

const SAFE_STATIC_CATALOG_IMAGE = /^\/(?:catalog-static|events-all)\/[A-Za-z0-9._/-]+$/;

export function resolveCatalogImageSrc(input: {
  id: string;
  image?: string;
  hasStoredPhoto?: boolean;
  name: string;
  category?: string;
}): string {
  if (input.hasStoredPhoto || isStoredCatalogPhotoRef(input.image, input.id)) {
    return catalogPhotoApiUrl(input.id);
  }

  const image = input.image?.trim() ?? "";
  if (SAFE_STATIC_CATALOG_IMAGE.test(image)) return image;
  return "";
}

const objectUrlCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

export function peekCatalogPhotoObjectUrl(catalogId: string): string | undefined {
  return objectUrlCache.get(catalogId);
}

/** Fetch once per catalog id per tab — reuse blob: URL for grid re-renders. */
export async function loadCatalogPhotoObjectUrl(catalogId: string): Promise<string> {
  const cached = objectUrlCache.get(catalogId);
  if (cached) return cached;

  const pending = inflight.get(catalogId);
  if (pending) return pending;

  const apiUrl = catalogPhotoApiUrl(catalogId);
  const promise = fetch(apiUrl)
    .then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.blob();
    })
    .then((blob) => {
      const objectUrl = URL.createObjectURL(blob);
      objectUrlCache.set(catalogId, objectUrl);
      inflight.delete(catalogId);
      return objectUrl;
    })
    .catch(() => {
      inflight.delete(catalogId);
      return "";
    });

  inflight.set(catalogId, promise);
  return promise;
}

export function prefetchCatalogPhotos(catalogIds: string[]): void {
  for (const id of catalogIds) {
    if (objectUrlCache.has(id) || inflight.has(id)) continue;
    void loadCatalogPhotoObjectUrl(id);
  }
}
