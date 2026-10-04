"use client";

import dynamic from "next/dynamic";
import {
  Banknote,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MessageSquare,
  Plus,
  Search,
  Star,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Button, Input, Modal, Select } from "@/components/ui";
import { CatalogImage } from "@/components/trip-workspace/CatalogImage";
import { prefetchCatalogPhotos } from "@/lib/catalogPhoto";
import { catalogDisplayName, defaultVisitDuration } from "@/lib/catalogLocations";
import {
  LOCATION_CATEGORIES,
  type CatalogLocation,
  type LocationCategory,
} from "@/types/tripLocationsCatalog";
import { showToast } from "@/lib/toast";
import { api, ApiError } from "@/lib/apiClient";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import {
  addLocationSelection,
  removeLocationSelection,
  updateLocationSelection,
  useLocationCatalog,
  useTripLocations,
  type LocationCatalogPage,
  type TripLocationSelection,
} from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { emitTripSync } from "@/lib/tripSyncBus";
import type { RoutePlaceInput } from "@/lib/tripLocationRouteSync";
import { TripLocationsSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripLocationsView.module.scss";

interface TripLocationsViewProps {
  tripId: string;
}

const PAGE_SIZE = 24;
const MAP_PAGE_SIZE = 100;

const TripLocationsCatalogMap = dynamic(
  () => import("./TripLocationsCatalogMap").then((module) => ({ default: module.TripLocationsCatalogMap })),
  { ssr: false },
);

function truncateDescription(text: string, max = 140): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max).trim()}…`;
}

function mapsUrl(coords: [number, number]): string {
  return `https://yandex.ru/maps/?${new URLSearchParams({
    ll: `${coords[1]},${coords[0]}`,
    z: "14",
  }).toString()}`;
}

function routePointLimitFromError(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.body?.code !== "ROUTE_POINT_LIMIT") return null;
  const value = Number(error.body?.maxRoutePoints ?? 5);
  return Number.isFinite(value) && value > 0 ? value : 5;
}

function LocationImage({
  place,
  label,
  variant = "card",
  onFailure,
}: {
  place: CatalogLocation;
  label: string;
  variant?: "card" | "hero";
  onFailure?: () => void;
}) {
  return (
    <CatalogImage
      place={place}
      alt={label}
      className={variant === "hero" ? styles.heroImage : styles.cardImage}
      loading={variant === "hero" ? "eager" : "lazy"}
      onError={onFailure}
    />
  );
}

export function TripLocationsView({ tripId }: TripLocationsViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { isGuest, isHydrated, user } = useAuthStore();

  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const setRoutePoints = useTripsStore((s) => s.setRoutePoints);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<LocationCategory>("all");
  const [city, setCity] = useState("");
  const [minPriceInput, setMinPriceInput] = useState("");
  const [maxPriceInput, setMaxPriceInput] = useState("");
  const [detailPlace, setDetailPlace] = useState<CatalogLocation | null>(null);
  const [failedPhotoIds, setFailedPhotoIds] = useState<Set<string>>(() => new Set());
  const placeCacheRef = useRef(new Map<string, CatalogLocation>());
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [mapLocations, setMapLocations] = useState<CatalogLocation[]>([]);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [category, city, debouncedQuery, minPriceInput, maxPriceInput]);

  const minPrice = useMemo(() => {
    if (!minPriceInput.trim()) return undefined;
    const value = Number(minPriceInput);
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }, [minPriceInput]);
  const maxPrice = useMemo(() => {
    if (!maxPriceInput.trim()) return undefined;
    const value = Number(maxPriceInput);
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }, [maxPriceInput]);
  const invalidPriceRange = minPrice !== undefined && maxPrice !== undefined && maxPrice < minPrice;

  const buildCatalogParams = useCallback((requestedPage: number, limit: number, includePhotoOnly: boolean) => {
    const params = new URLSearchParams({ page: String(requestedPage), limit: String(limit) });
    if (includePhotoOnly) params.set("withPhoto", "1");
    if (category === "lodging") params.set("theme", "lodging");
    else if (category === "sightseeing") params.set("theme", "sightseeing");
    else if (category === "unesco") params.set("theme", "unesco-world-heritage,unesco-tentative,unesco-intangible");
    else if (category !== "all") params.set("category", category);
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (city) params.set("city", city);
    if (!invalidPriceRange && minPrice !== undefined) params.set("minPrice", String(minPrice));
    if (!invalidPriceRange && maxPrice !== undefined) params.set("maxPrice", String(maxPrice));
    return params;
  }, [category, city, debouncedQuery, invalidPriceRange, maxPrice, minPrice]);

  useEffect(() => {
    if (viewMode !== "map" || !invalidPriceRange) return;
    setMapLocations([]);
    setMapError(null);
    setMapLoading(false);
  }, [invalidPriceRange, viewMode]);

  useEffect(() => {
    if (viewMode !== "map" || invalidPriceRange) return;
    const controller = new AbortController();
    let cancelled = false;

    const loadAllFilteredPlaces = async () => {
      setMapLoading(true);
      setMapError(null);
      try {
        const firstParams = buildCatalogParams(1, MAP_PAGE_SIZE, false);
        const first = await api.get<LocationCatalogPage>(`/locations/catalog?${firstParams.toString()}`, {
          skipAuth: true,
          signal: controller.signal,
        });
        const totalPagesForMap = Math.max(1, Number(first.totalPages || 1));
        const remaining = totalPagesForMap > 1
          ? await Promise.all(Array.from({ length: totalPagesForMap - 1 }, (_, index) => {
              const params = buildCatalogParams(index + 2, MAP_PAGE_SIZE, false);
              return api.get<LocationCatalogPage>(`/locations/catalog?${params.toString()}`, {
                skipAuth: true,
                signal: controller.signal,
              });
            }))
          : [];
        if (cancelled) return;
        const all = [first, ...remaining]
          .flatMap((result) => result.items ?? [])
          .filter((item): item is CatalogLocation => {
            const place = item as CatalogLocation;
            return Boolean(place?.id && Array.isArray(place.coordinates) && place.coordinates.length === 2);
          });
        const unique = new Map<string, CatalogLocation>();
        for (const place of all) unique.set(place.id, place);
        const next = [...unique.values()];
        next.forEach((place) => placeCacheRef.current.set(place.id, place));
        setMapLocations(next);
      } catch {
        if (controller.signal.aborted || cancelled) return;
        setMapError(t("tripWorkspace.locations.mapLoadError"));
      } finally {
        if (!cancelled) setMapLoading(false);
      }
    };

    void loadAllFilteredPlaces();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [buildCatalogParams, invalidPriceRange, t, viewMode]);

  const {
    data: catalogPage,
    isLoading: catalogLoading,
    hasLoaded: catalogLoaded,
    error: catalogError,
    refetch: refetchCatalog,
  } = useLocationCatalog({
    category,
    page,
    q: debouncedQuery,
    city,
    minPrice: invalidPriceRange ? undefined : minPrice,
    maxPrice: invalidPriceRange ? undefined : maxPrice,
    limit: PAGE_SIZE,
  });
  const { data: tripLocations, isLoading: selectedLoading, hasLoaded: selectedLoaded, refetch } = useTripLocations(tripId);

  const catalogRetryRef = useRef(false);

  useEffect(() => {
    if (!isHydrated || catalogRetryRef.current || catalogLoading) return;
    if (!catalogLoaded || !catalogError) return;
    catalogRetryRef.current = true;
    void refetchCatalog();
  }, [isHydrated, catalogLoaded, catalogError, catalogLoading, refetchCatalog]);

  const catalogLocations = useMemo(() => {
    if (!catalogPage?.items?.length) return [];
    return (catalogPage.items as CatalogLocation[]).filter((place) => Boolean(place.image && place.photo));
  }, [catalogPage?.items]);

  const totalCount = catalogPage?.total ?? 0;
  const cities = catalogPage?.cities ?? [];
  const totalPages = catalogPage?.totalPages ?? 0;
  const pageFetching = catalogLoading && catalogLoaded;

  useEffect(() => {
    for (const place of catalogLocations) {
      placeCacheRef.current.set(place.id, place);
    }
    prefetchCatalogPhotos(
      catalogLocations.filter((place) => place.hasStoredPhoto).map((place) => place.id)
    );
  }, [catalogLocations]);

  const skipServerSyncRef = useRef(false);
  const [savingRoute, setSavingRoute] = useState(false);

  const href = useCallback(
    (section: string, queryStr?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${queryStr ? `?${queryStr}` : ""}`, locale),
    [locale, tripId]
  );

  const routePointIds = useMemo(() => {
    const fromStore = new Set((trip?.routePoints ?? []).map((p) => p.id));
    if (!selectedLoaded) return fromStore;

    const fromServer = new Set(
      ((tripLocations?.selected ?? []) as Array<{ id: string }>).map((p) => p.id)
    );
    const inSync =
      fromStore.size === fromServer.size && [...fromStore].every((id) => fromServer.has(id));
    return inSync ? fromServer : fromStore;
  }, [selectedLoaded, trip?.routePoints, tripLocations?.selected]);

  useEffect(() => {
    const onRouteUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId?: string }>).detail;
      if (detail?.tripId === tripId) void refetch();
    };
    window.addEventListener("trip-route-updated", onRouteUpdated);
    return () => window.removeEventListener("trip-route-updated", onRouteUpdated);
  }, [refetch, tripId]);

  useEffect(() => {
    if (!tripLocations || isGuest || skipServerSyncRef.current) return;
    const selected = (tripLocations.selected ?? []) as Array<{
      id: string;
      name: string;
      description: string;
      coordinates: [number, number];
      estimatedTime?: string;
    }>;
    setRoutePoints(
      tripId,
      selected.map((p) => ({
        id: p.id,
        name: p.name,
        coordinates: p.coordinates,
        description: p.description,
        estimatedTime: p.estimatedTime?.trim() || defaultVisitDuration(locale),
      }))
    );
  }, [isGuest, locale, setRoutePoints, tripId, tripLocations]);

  const toRoutePlaces = useCallback(
    (ids: Set<string>, labels?: Map<string, { name: string; description: string }>): RoutePlaceInput[] => {
      const selected = (tripLocations?.selected ?? []) as Array<{
        id: string;
        name: string;
        description: string;
        coordinates: [number, number];
      }>;

      const places: RoutePlaceInput[] = [];
      for (const id of ids) {
        const label = labels?.get(id);
        const fromSelected = selected.find((s) => s.id === id);
        const cached = placeCacheRef.current.get(id);
        const fromTrip = trip?.routePoints.find((p) => p.id === id);

        if (fromSelected) {
          places.push({
            id,
            name: label?.name ?? fromSelected.name,
            description: label?.description ?? fromSelected.description,
            coordinates: fromSelected.coordinates,
            image: cached?.image,
          });
          continue;
        }
        if (cached) {
          places.push({
            id: cached.id,
            name: label?.name ?? catalogDisplayName(cached, locale),
            description: label?.description ?? cached.description,
            coordinates: cached.coordinates,
            image: cached.image,
          });
          continue;
        }
        if (fromTrip) {
          places.push({
            id: fromTrip.id,
            name: label?.name ?? fromTrip.name,
            description: label?.description ?? fromTrip.description,
            coordinates: fromTrip.coordinates,
          });
        }
      }
      return places;
    },
    [locale, trip?.routePoints, tripLocations?.selected]
  );

  const applyRoutePoints = useCallback(
    (ids: Set<string>, labels?: Map<string, { name: string; description: string }>) => {
      const places = toRoutePlaces(ids, labels);
      setRoutePoints(
        tripId,
        places.map((p) => {
          const cachedDuration = placeCacheRef.current.get(p.id)?.duration?.trim();
          const existingDuration = trip?.routePoints.find((point) => point.id === p.id)?.estimatedTime?.trim();
          return {
            id: p.id,
            name: p.name,
            coordinates: p.coordinates,
            description: p.description,
            estimatedTime: cachedDuration || existingDuration || defaultVisitDuration(locale),
          };
        })
      );
      return places;
    },
    [locale, setRoutePoints, toRoutePlaces, trip?.routePoints, tripId]
  );

  useEffect(() => {
    const fromUrl = searchParams.get("category");
    if (fromUrl && LOCATION_CATEGORIES.some((c) => c.id === fromUrl)) {
      setCategory(fromUrl as LocationCategory);
    }
  }, [searchParams]);

  useEffect(() => {
    setCity(searchParams.get("city") ?? "");
  }, [searchParams]);

  const setCategoryFilter = (next: LocationCategory) => {
    setCategory(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("category");
    else params.set("category", next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const setCityFilter = (next: string) => {
    setCity(next);
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set("city", next);
    else params.delete("city");
    router.replace(`${pathname}${params.size ? `?${params.toString()}` : ""}`, { scroll: false });
  };

  const dedupedCatalogLocations = useMemo(() => {
    const byPhysicalPlace = new Map<string, CatalogLocation>();
    for (const place of catalogLocations) {
      const name = catalogDisplayName(place, locale)
        .toLocaleLowerCase(locale)
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      const [lat, lng] = place.coordinates;
      // Three decimals is roughly a 100 m cell: enough to merge duplicate
      // imports whose geocoders disagree slightly, while the normalized name
      // keeps unrelated nearby places separate.
      const key = `${name}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
      const current = byPhysicalPlace.get(key);
      if (!current) {
        byPhysicalPlace.set(key, place);
        continue;
      }
      const currentSelected = routePointIds.has(current.id);
      const nextSelected = routePointIds.has(place.id);
      if ((!currentSelected && nextSelected) || (!current.hasStoredPhoto && place.hasStoredPhoto)) {
        byPhysicalPlace.set(key, place);
      }
    }
    return Array.from(byPhysicalPlace.values());
  }, [catalogLocations, locale, routePointIds]);

  const filtered = useMemo(
    () => dedupedCatalogLocations.filter((place) => !failedPhotoIds.has(place.id)),
    [dedupedCatalogLocations, failedPhotoIds]
  );

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = totalCount === 0 ? 0 : Math.min(page * PAGE_SIZE, totalCount);

  const goToPage = (nextPage: number) => {
    if (nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) return;
    setPage(nextPage);
    document.querySelector(`.${styles.grid}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const selectionByCatalogId = useMemo(
    () => new Map((tripLocations?.selected ?? []).map((selection) => [selection.id, selection])),
    [tripLocations?.selected]
  );

  const membershipByUserId = useMemo(
    () => new Map((trip?.members ?? []).filter((member) => member.membershipId).map((member) => [member.id, member.membershipId!])),
    [trip?.members]
  );
  const memberNameByMembershipId = useMemo(
    () => new Map((trip?.members ?? []).filter((member) => member.membershipId).map((member) => [member.membershipId!, member.name])),
    [trip?.members]
  );
  const currentMembershipId = user?.id ? membershipByUserId.get(user.id) : undefined;

  const effectiveAssignments = useCallback((selection: TripLocationSelection): string[] => {
    if (selection.assignedMembershipIds.length > 0) return selection.assignedMembershipIds;
    if (!selection.addedBy) return [];
    const legacyMembershipId = membershipByUserId.get(selection.addedBy);
    return legacyMembershipId ? [legacyMembershipId] : [];
  }, [membershipByUserId]);

  const selectionParticipantNames = useCallback((selection: TripLocationSelection): string[] =>
    effectiveAssignments(selection)
      .map((membershipId) => memberNameByMembershipId.get(membershipId))
      .filter((name): name is string => Boolean(name)),
  [effectiveAssignments, memberNameByMembershipId]);

  const handleToggleRoute = async (place: CatalogLocation, e?: React.MouseEvent) => {
    if (savingRoute) return;
    e?.stopPropagation();
    placeCacheRef.current.set(place.id, place);
    const name = catalogDisplayName(place, locale);
    const description = t(place.descriptionKey, place.description);
    const previousIds = new Set(routePointIds);
    const labels = new Map<string, { name: string; description: string }>();
    for (const id of previousIds) {
      const fromSelected = (tripLocations?.selected as Array<{ id: string; name: string; description: string }> | undefined)?.find(
        (p) => p.id === id
      );
      const cached = placeCacheRef.current.get(id);
      const source = fromSelected
        ? { name: fromSelected.name, description: fromSelected.description }
        : cached
          ? { name: cached.name, description: cached.description }
          : null;
      if (source) {
        labels.set(id, {
          name: cached ? catalogDisplayName(cached, locale) : source.name,
          description: t(cached?.descriptionKey ?? "", source.description),
        });
      }
    }
    labels.set(place.id, { name, description });

    const persistedSelection = selectionByCatalogId.get(place.id);

    // In a group trip each participant owns their own activity choice. The
    // route remains the union of all participants' choices.
    if (!isGuest && currentMembershipId && persistedSelection) {
      const assigned = effectiveAssignments(persistedSelection);
      const selectedByMe = assigned.includes(currentMembershipId);
      const nextAssignments = selectedByMe
        ? assigned.filter((membershipId) => membershipId !== currentMembershipId)
        : [...new Set([...assigned, currentMembershipId])];

      if (selectedByMe && nextAssignments.length === 0) {
        if (!window.confirm(t("tripWorkspace.locations.removeImpactConfirm", {
          name,
          defaultValue: `Remove ${name}? The route, calendar, and budget will be recalculated.`,
        }))) {
          return;
        }
        const nextRouteIds = new Set(previousIds);
        nextRouteIds.delete(place.id);
        labels.delete(place.id);
        applyRoutePoints(nextRouteIds, labels);

        setSavingRoute(true);
        skipServerSyncRef.current = true;
        try {
          await ensureTripOnServer(tripId);
          await removeLocationSelection(tripId, persistedSelection.selectionId, persistedSelection.revision);
          emitTripSync({ type: "location:removed", tripId, placeId: place.id, placeName: name });
          dispatchItineraryUpdated(tripId);
          await refetch();
          showToast.info(t("tripWorkspace.locations.removedMyChoice", { name }));
        } catch {
          skipServerSyncRef.current = false;
          applyRoutePoints(previousIds);
          showToast.error(t("tripWorkspace.locations.saveError"));
        } finally {
          setSavingRoute(false);
          skipServerSyncRef.current = false;
        }
        return;
      }

      setSavingRoute(true);
      skipServerSyncRef.current = true;
      try {
        await ensureTripOnServer(tripId);
        await updateLocationSelection(tripId, persistedSelection.selectionId, {
          revision: persistedSelection.revision,
          assignedMembershipIds: nextAssignments,
        });
        dispatchItineraryUpdated(tripId);
        await refetch();
        if (selectedByMe) {
          showToast.info(t("tripWorkspace.locations.removedMyChoice", { name }));
        } else {
          showToast.success(t("tripWorkspace.locations.selectedForMeToast", { name }));
        }
      } catch {
        showToast.error(t("tripWorkspace.locations.saveError"));
      } finally {
        setSavingRoute(false);
        skipServerSyncRef.current = false;
      }
      return;
    }

    const next = new Set(previousIds);
    if (next.has(place.id)) {
      if (
        !isGuest &&
        !window.confirm(t("tripWorkspace.locations.removeImpactConfirm", {
          name,
          defaultValue: `Remove ${name}? The route, calendar, and budget will be recalculated.`,
        }))
      ) {
        return;
      }
      next.delete(place.id);
      labels.delete(place.id);
      applyRoutePoints(next, labels);

      if (!isGuest) {
        setSavingRoute(true);
        skipServerSyncRef.current = true;
        try {
          await ensureTripOnServer(tripId);
          if (!persistedSelection) throw new Error("Selection metadata is not loaded");
          await removeLocationSelection(tripId, persistedSelection.selectionId, persistedSelection.revision);
          emitTripSync({ type: "location:removed", tripId, placeId: place.id, placeName: name });
          dispatchItineraryUpdated(tripId);
          await refetch();
          showToast.info(t("tripWorkspace.locations.removedFromRoute", { name }));
        } catch {
          skipServerSyncRef.current = false;
          applyRoutePoints(previousIds);
          showToast.error(t("tripWorkspace.locations.saveError"));
        } finally {
          setSavingRoute(false);
          skipServerSyncRef.current = false;
        }
      } else {
        emitTripSync({ type: "location:removed", tripId, placeId: place.id, placeName: name });
        showToast.info(t("tripWorkspace.locations.removedFromRoute", { name }));
      }
      return;
    }

    if (isGuest && previousIds.size >= 5) {
      showToast.error(t("tripWorkspace.locations.freeRoutePointLimit", { max: 5 }));
      return;
    }

    next.add(place.id);
    applyRoutePoints(next, labels);

    if (!isGuest) {
      setSavingRoute(true);
      skipServerSyncRef.current = true;
      try {
        await ensureTripOnServer(tripId);
        await addLocationSelection(
          tripId,
          place.id,
          "manual",
          currentMembershipId ? [currentMembershipId] : undefined
        );
        emitTripSync({
          type: "location:added",
          tripId,
          place: { id: place.id, name, description, coordinates: place.coordinates, image: place.image },
        });
        dispatchItineraryUpdated(tripId);
        await refetch();
        showToast.success(currentMembershipId
          ? t("tripWorkspace.locations.selectedForMeToast", { name })
          : t("tripWorkspace.locations.addedToRoute", { name }));
      } catch (error) {
        skipServerSyncRef.current = false;
        applyRoutePoints(previousIds);
        const maxRoutePoints = routePointLimitFromError(error);
        showToast.error(
          maxRoutePoints
            ? t("tripWorkspace.locations.freeRoutePointLimit", { max: maxRoutePoints })
            : t("tripWorkspace.locations.saveError")
        );
      } finally {
        setSavingRoute(false);
        skipServerSyncRef.current = false;
      }
    } else {
      emitTripSync({
        type: "location:added",
        tripId,
        place: { id: place.id, name, description, coordinates: place.coordinates, image: place.image },
      });
      showToast.success(t("tripWorkspace.locations.addedToRoute", { name }));
    }
  };

  const openMaps = (place: CatalogLocation) => {
    window.open(mapsUrl(place.coordinates), "_blank", "noopener,noreferrer");
  };

  const goToBudget = () => router.push(href("budget"));
  const goToCalendar = () => router.push(href("calendar"));
  const goToChat = () => router.push(withLocale(`/dashboard/trip/${tripId}`, locale));

  const clearFilters = () => {
    setQuery("");
    setCategory("all");
    setCity("");
    setMinPriceInput("");
    setMaxPriceInput("");
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("category");
    params.delete("city");
    router.replace(`${pathname}${params.size ? `?${params.toString()}` : ""}`, { scroll: false });
  };

  const detailSelection = detailPlace ? selectionByCatalogId.get(detailPlace.id) : undefined;
  const detailAssignedNames = detailSelection ? selectionParticipantNames(detailSelection) : [];
  const detailSelectedByMe = Boolean(
    !isGuest && currentMembershipId && detailSelection && effectiveAssignments(detailSelection).includes(currentMembershipId)
  );

  if (!isGuest && !catalogLoaded && !selectedLoaded && (catalogLoading || selectedLoading)) {
    return <TripLocationsSkeleton />;
  }

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.header}>
        <div className={styles.viewSwitch}>
          <Select
            value={viewMode}
            onChange={(event) => setViewMode(event.target.value as "list" | "map")}
            aria-label={t("tripWorkspace.locations.viewMode")}
          >
            <option value="list">{t("tripWorkspace.locations.viewList")}</option>
            <option value="map">{t("tripWorkspace.locations.viewMap")}</option>
          </Select>
        </div>

        <div className={styles.headerActions}>
          <div className={styles.categoryFilter}>
            <Select
              value={category}
              onChange={(event) => setCategoryFilter(event.target.value as LocationCategory)}
              aria-label={t("tripWorkspace.locations.categoryFilter")}
            >
              {LOCATION_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id === "all" ? t("tripWorkspace.locations.allCategories") : t(item.labelKey)}
                </option>
              ))}
            </Select>
          </div>
          <div className={styles.cityFilter}>
            <Select
              value={city}
              onChange={(event) => setCityFilter(event.target.value)}
              aria-label={t("tripWorkspace.locations.cityFilter")}
            >
              <option value="">{t("tripWorkspace.locations.allCities")}</option>
              {cities.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </Select>
          </div>
          <div className={styles.priceRange}>
            <Input
              type="number"
              min={0}
              inputMode="decimal"
              value={minPriceInput}
              onChange={(event) => setMinPriceInput(event.target.value)}
              placeholder={t("tripWorkspace.locations.minPrice")}
              aria-label={t("tripWorkspace.locations.minPrice")}
            />
            <span aria-hidden>–</span>
            <Input
              type="number"
              min={0}
              inputMode="decimal"
              value={maxPriceInput}
              onChange={(event) => setMaxPriceInput(event.target.value)}
              placeholder={t("tripWorkspace.locations.maxPrice")}
              aria-label={t("tripWorkspace.locations.maxPrice")}
              aria-invalid={invalidPriceRange || undefined}
            />
          </div>
          <div className={styles.searchWrap} data-alesya-target="locations-search">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("tripWorkspace.locations.searchPlaceholder")}
              iconLeft={<Search size={16} />}
              aria-label={t("tripWorkspace.locations.searchPlaceholder")}
            />
          </div>
        </div>
      </header>

      {invalidPriceRange && (
        <p className={styles.filterError} role="alert">{t("tripWorkspace.locations.priceRangeError")}</p>
      )}

      <div className={styles.filters} role="tablist" aria-label={t("tripWorkspace.locations.filtersLabel")}>
        {LOCATION_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            className={cn(styles.filterBtn, category === item.id && styles.filterBtnActive)}
            onClick={() => setCategoryFilter(item.id)}
          >
            {t(item.labelKey)}
          </button>
        ))}
      </div>

      {viewMode === "map" ? (
        <div className={styles.mapSection}>
          <div className={styles.mapSummary}>
            <span>{t("tripWorkspace.locations.mapCount", { count: mapLocations.length })}</span>
            {mapLoading && <span>{t("tripWorkspace.locations.mapLoading")}</span>}
          </div>
          {mapError ? (
            <div className={styles.empty}><p>{mapError}</p></div>
          ) : mapLoading && mapLocations.length === 0 ? (
            <div className={styles.mapLoadingState}>{t("tripWorkspace.locations.mapLoading")}</div>
          ) : mapLocations.length > 0 ? (
            <TripLocationsCatalogMap
              places={mapLocations}
              locale={locale}
              selectedIds={routePointIds}
              onPlaceClick={setDetailPlace}
            />
          ) : (
            <div className={styles.empty}><p>{t("tripWorkspace.locations.noResults")}</p></div>
          )}
        </div>
      ) : (
<>
      <div className={cn(styles.grid, pageFetching && styles.gridLoading)}>
        {filtered.map((place, index) => {
          const isInGroupRoute = routePointIds.has(place.id);
          const selection = selectionByCatalogId.get(place.id);
          const assignedNames = selection ? selectionParticipantNames(selection) : [];
          const selectedByMe = Boolean(
            !isGuest && currentMembershipId && selection && effectiveAssignments(selection).includes(currentMembershipId)
          );
          const name = catalogDisplayName(place, locale);
          const description = truncateDescription(t(place.descriptionKey, place.description));
          const priceLabel = place.entryFee != null
            ? `${place.entryFee} BYN${place.entryFeeMeta?.stale ? ` · ${t("tripWorkspace.locations.stale")}` : ""}`
            : null;
          const durationLabel = place.durationKey && place.duration
            ? t(place.durationKey, place.duration)
            : place.duration?.trim() || defaultVisitDuration(locale);

          return (
            <article
              key={place.id}
              className={cn(styles.card, isInGroupRoute && styles.cardAdded)}
              onClick={() => setDetailPlace(place)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setDetailPlace(place);
                }
              }}
              tabIndex={0}
              role="button"
            >
              <div className={styles.cardImageWrap}>
                <LocationImage
                  place={place}
                  label={name}
                  onFailure={() => setFailedPhotoIds((current) => {
                    if (current.has(place.id)) return current;
                    const next = new Set(current);
                    next.add(place.id);
                    return next;
                  })}
                />
                {place.rating != null && (
                  <span className={styles.ratingBadge}>
                    <Star size={12} fill="currentColor" aria-hidden />
                    {place.rating.toFixed(1)}
                  </span>
                )}
              </div>

              <div className={styles.cardBody}>
                <h2 className={styles.cardTitle}>{name}</h2>
                <p className={styles.cardDescription}>{description}</p>
                {selection && (
                  <p className={styles.attribution}>
                    {assignedNames.length > 0
                      ? t("tripWorkspace.locations.selectedBy", { names: assignedNames.join(", ") })
                      : t("tripWorkspace.locations.addedBy", {
                          name: selection.addedByName ?? t("tripWorkspace.locations.unknownAuthor"),
                          date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })
                            .format(new Date(selection.addedAt)),
                        })}
                    {selection.source === "alesya" ? ` · ${t("tripWorkspace.locations.sourceAlesya")}` : ""}
                  </p>
                )}

                <div className={styles.cardMeta}>
                  {priceLabel && (
                    <button
                      type="button"
                      className={styles.metaBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        goToBudget();
                        showToast.info(t("tripWorkspace.locations.priceHint", { price: priceLabel }));
                      }}
                    >
                      <Banknote size={14} aria-hidden />
                      {priceLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.metaBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      goToCalendar();
                      showToast.info(t("tripWorkspace.locations.durationHint", { duration: durationLabel }));
                    }}
                  >
                    <Clock size={14} aria-hidden />
                    {durationLabel}
                  </button>
                </div>

                <Button
                  size="sm"
                  variant={(isGuest ? isInGroupRoute : selectedByMe) ? "outline" : "secondary"}
                  block
                  leftIcon={(isGuest ? isInGroupRoute : selectedByMe) ? <X size={15} /> : <Plus size={15} />}
                  className={cn(styles.addBtn, (isGuest ? isInGroupRoute : selectedByMe) && styles.addBtnActive)}
                  data-alesya-target={index === 0 ? "locations-add" : undefined}
                  onClick={(e) => void handleToggleRoute(place, e)}
                  disabled={savingRoute}
                >
                  {isGuest
                    ? (isInGroupRoute ? t("tripWorkspace.locations.removeFromRoute") : t("tripWorkspace.locations.addToRoute"))
                    : (selectedByMe ? t("tripWorkspace.locations.removeMyChoice") : t("tripWorkspace.locations.selectForMe"))}
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      {totalCount > 0 && (
        <nav className={styles.pagination} aria-label={t("tripWorkspace.locations.pagination")}>
          <p className={styles.paginationSummary}>
            {t("tripWorkspace.locations.pageRange", {
              from: rangeStart,
              to: rangeEnd,
              total: totalCount,
            })}
          </p>
          <div className={styles.paginationControls}>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<ChevronLeft size={16} />}
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1 || pageFetching}
            >
              {t("common.back")}
            </Button>
            <span className={styles.paginationPage}>
              {t("tripWorkspace.locations.pageOf", {
                page,
                total: totalPages,
              })}
            </span>
            <Button
              size="sm"
              variant="outline"
              rightIcon={<ChevronRight size={16} />}
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages || pageFetching}
            >
              {t("common.next")}
            </Button>
          </div>
        </nav>
      )}

</>
      )}

      {viewMode === "list" && catalogError && !pageFetching && (
        <div className={styles.empty}>
          <p>{t("tripWorkspace.locations.loadError")}</p>
          <p className={styles.emptyHint}>
            {t("tripWorkspace.locations.loadErrorHint")}
          </p>
          <Button size="sm" variant="primary" onClick={() => void refetchCatalog()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {viewMode === "list" && !catalogError && filtered.length === 0 && !pageFetching && (
        <div className={styles.empty}>
          <p>{t("tripWorkspace.locations.noResults")}</p>
          <Button size="sm" variant="outline" onClick={clearFilters}>
            {t("tripWorkspace.locations.clearFilters")}
          </Button>
        </div>
      )}

      <Modal
        open={!!detailPlace}
        onClose={() => setDetailPlace(null)}
        hideCloseButton={false}
        size="sm"
        className={styles.locationModal}
        bodyClassName={styles.locationModalBody}
        footer={
          detailPlace && (
            <div className={styles.sheetFooter}>
              {(isGuest ? routePointIds.has(detailPlace.id) : detailSelectedByMe) ? (
                <button
                  type="button"
                  className={styles.sheetRemoveLink}
                  onClick={() => void handleToggleRoute(detailPlace)}
                >
                  {isGuest ? t("tripWorkspace.locations.removeFromRoute") : t("tripWorkspace.locations.removeMyChoice")}
                </button>
              ) : (
                <Button
                  variant="primary"
                  block
                  leftIcon={<Plus size={16} />}
                  onClick={() => {
                    void handleToggleRoute(detailPlace).then(() => setDetailPlace(null));
                  }}
                >
                  {isGuest ? t("tripWorkspace.locations.addToRoute") : t("tripWorkspace.locations.selectForMe")}
                </Button>
              )}
            </div>
          )
        }
      >
        {detailPlace && (
          <div className={styles.sheet}>
            <div className={styles.sheetHero}>
              <LocationImage
                place={detailPlace}
                label={catalogDisplayName(detailPlace, locale)}
                variant="hero"
              />
              <div className={styles.sheetHeroOverlay} aria-hidden />
              <div className={styles.sheetHeroBadges}>
                {detailPlace.rating != null && (
                  <span className={styles.sheetRating}>
                    <Star size={12} fill="currentColor" aria-hidden />
                    {detailPlace.rating.toFixed(1)}
                  </span>
                )}
              </div>
            </div>

            <div className={styles.sheetContent}>
              <h2 className={styles.sheetTitle}>{catalogDisplayName(detailPlace, locale)}</h2>
              <p className={styles.sheetDescription}>
                {t(detailPlace.descriptionKey, detailPlace.description)}
              </p>
              {detailSelection && (
                <p className={styles.attribution}>
                  {detailAssignedNames.length > 0
                    ? t("tripWorkspace.locations.selectedBy", { names: detailAssignedNames.join(", ") })
                    : t("tripWorkspace.locations.addedBy", {
                        name: detailSelection.addedByName ?? t("tripWorkspace.locations.unknownAuthor"),
                        date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })
                          .format(new Date(detailSelection.addedAt)),
                      })}
                </p>
              )}

              <div className={styles.sheetStats}>
                {detailPlace.entryFee != null && (
                  <div className={styles.statChip}>
                    <Banknote size={15} aria-hidden />
                    <span>
                      {`${detailPlace.entryFee} BYN${detailPlace.entryFeeMeta?.stale ? ` · ${t("tripWorkspace.locations.stale")}` : ""}`}
                    </span>
                  </div>
                )}
                <div className={styles.statChip}>
                  <Clock size={15} aria-hidden />
                  <span>
                    {detailPlace.durationKey && detailPlace.duration
                      ? t(detailPlace.durationKey, detailPlace.duration)
                      : detailPlace.duration?.trim() || defaultVisitDuration(locale)}
                  </span>
                </div>
              </div>

              {detailPlace.photo && (
                <p className={styles.photoCredit}>
                  {t("tripWorkspace.locations.photoCredit", {
                    attribution: detailPlace.photo.attribution,
                    license: detailPlace.photo.license,
                  })}{" "}
                  {detailPlace.photo.sourceUrl ? (
                    <a href={detailPlace.photo.sourceUrl} target="_blank" rel="noopener noreferrer">
                      {t("tripWorkspace.locations.source")}
                    </a>
                  ) : null}
                </p>
              )}

              <div className={styles.sheetActions}>
                <button type="button" className={styles.sheetAction} onClick={() => openMaps(detailPlace)}>
                  <ExternalLink size={18} />
                  <span>{t("tripWorkspace.locations.openMaps")}</span>
                </button>
                <button type="button" className={styles.sheetAction} onClick={goToChat}>
                  <MessageSquare size={18} />
                  <span>{t("tripWorkspace.locations.askAlesyaShort")}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
