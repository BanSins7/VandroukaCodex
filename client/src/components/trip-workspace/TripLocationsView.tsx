"use client";

import {
  ArrowRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquare,
  Plus,
  Route,
  Search,
  Star,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Badge, Button, Input, Modal } from "@/components/ui";
import { CatalogImage } from "@/components/trip-workspace/CatalogImage";
import { prefetchCatalogPhotos } from "@/lib/catalogPhoto";
import { catalogDisplayName } from "@/lib/catalogLocations";
import {
  LOCATION_CATEGORIES,
  type CatalogLocation,
  type LocationCategory,
} from "@/types/tripLocationsCatalog";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { saveLocationSelections, useLocationCatalog, useTripLocations } from "@/hooks/useTripWorkspaceSections";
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

function truncateDescription(text: string, max = 140): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max).trim()}…`;
}

function categoryLabel(category: CatalogLocation["category"], t: TFunction) {
  const item = LOCATION_CATEGORIES.find((c) => c.id === category);
  return item ? t(item.labelKey, item.fallback) : category;
}

function mapsUrl(coords: [number, number]): string {
  return `https://yandex.ru/maps/?${new URLSearchParams({
    ll: `${coords[1]},${coords[0]}`,
    z: "14",
  }).toString()}`;
}

function LocationImage({
  place,
  label,
  variant = "card",
}: {
  place: CatalogLocation;
  label: string;
  variant?: "card" | "hero";
}) {
  return (
    <CatalogImage
      place={place}
      alt={label}
      className={variant === "hero" ? styles.heroImage : styles.cardImage}
      fallbackClassName={cn(
        styles.cardImageFallback,
        variant === "hero" && styles.heroImageFallback,
        styles[`fallback_${place.category}`]
      )}
      iconSize={variant === "hero" ? 36 : 28}
      loading={variant === "hero" ? "eager" : "lazy"}
      fallback={<MapPin size={variant === "hero" ? 36 : 28} aria-hidden />}
    />
  );
}

export function TripLocationsView({ tripId }: TripLocationsViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { isGuest, isHydrated } = useAuthStore();

  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const setRoutePoints = useTripsStore((s) => s.setRoutePoints);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<LocationCategory>("all");
  const [detailPlace, setDetailPlace] = useState<CatalogLocation | null>(null);
  const placeCacheRef = useRef(new Map<string, CatalogLocation>());

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [category, debouncedQuery]);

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
    if (catalogPage?.items?.length) return catalogPage.items as CatalogLocation[];
    return [];
  }, [catalogPage?.items]);

  const totalCount = catalogPage?.total ?? 0;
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
        estimatedTime: p.estimatedTime ?? "",
      }))
    );
  }, [isGuest, setRoutePoints, tripId, tripLocations]);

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
        places.map((p) => ({
          id: p.id,
          name: p.name,
          coordinates: p.coordinates,
          description: p.description,
          estimatedTime: "",
        }))
      );
      return places;
    },
    [setRoutePoints, toRoutePlaces, tripId]
  );

  useEffect(() => {
    const fromUrl = searchParams.get("category");
    if (fromUrl && LOCATION_CATEGORIES.some((c) => c.id === fromUrl)) {
      setCategory(fromUrl as LocationCategory);
    }
  }, [searchParams]);

  const setCategoryFilter = (next: LocationCategory) => {
    setCategory(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("category");
    else params.set("category", next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const filtered = catalogLocations;

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = totalCount === 0 ? 0 : Math.min(page * PAGE_SIZE, totalCount);

  const goToPage = (nextPage: number) => {
    if (nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) return;
    setPage(nextPage);
    document.querySelector(`.${styles.grid}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const inRouteCount = routePointIds.size;

  const catalogIdsForSave = useCallback((ids: Iterable<string>) => {
    return [...ids].filter((id) => !id.startsWith("stop-") && !id.startsWith("leg-"));
  }, []);

  const handleToggleRoute = async (place: CatalogLocation, e?: React.MouseEvent) => {
    if (savingRoute) return;
    e?.stopPropagation();
    placeCacheRef.current.set(place.id, place);
    const name = catalogDisplayName(place, locale);
    const description = t(place.descriptionKey, place.description);
    const previousIds = new Set(routePointIds);
    const next = new Set(routePointIds);
    const labels = new Map<string, { name: string; description: string }>();
    for (const id of next) {
      const fromSelected = (tripLocations?.selected as Array<{ id: string; name: string; description: string }> | undefined)?.find(
        (p) => p.id === id
      );
      const cached = placeCacheRef.current.get(id);
      const p = fromSelected
        ? { name: fromSelected.name, description: fromSelected.description }
        : cached
          ? { name: cached.name, description: cached.description }
          : null;
      if (p) {
        labels.set(id, {
          name: cached ? catalogDisplayName(cached, locale) : p.name,
          description: t(cached?.descriptionKey ?? "", p.description),
        });
      }
    }
    labels.set(place.id, { name, description });

    if (next.has(place.id)) {
      next.delete(place.id);
      labels.delete(place.id);
      applyRoutePoints(next, labels);

      if (!isGuest) {
        setSavingRoute(true);
        skipServerSyncRef.current = true;
        try {
          await ensureTripOnServer(tripId);
          await saveLocationSelections(tripId, catalogIdsForSave(next));
          emitTripSync({
            type: "location:removed",
            tripId,
            placeId: place.id,
            placeName: name,
          });
          dispatchItineraryUpdated(tripId);
          await refetch();
          showToast.info(t("tripWorkspace.locations.removedFromRoute", "{{name}} убрано из маршрута", { name }));
        } catch {
          skipServerSyncRef.current = false;
          applyRoutePoints(previousIds);
          showToast.error(t("tripWorkspace.locations.saveError", "Не удалось сохранить локации"));
        } finally {
          setSavingRoute(false);
          skipServerSyncRef.current = false;
        }
      } else {
        emitTripSync({
          type: "location:removed",
          tripId,
          placeId: place.id,
          placeName: name,
        });
        showToast.info(t("tripWorkspace.locations.removedFromRoute", "{{name}} убрано из маршрута", { name }));
      }
      return;
    }

    next.add(place.id);
    applyRoutePoints(next, labels);

    if (!isGuest) {
      setSavingRoute(true);
      skipServerSyncRef.current = true;
      try {
        await ensureTripOnServer(tripId);
        await saveLocationSelections(tripId, catalogIdsForSave(next));
        emitTripSync({
          type: "location:added",
          tripId,
          place: {
            id: place.id,
            name,
            description,
            coordinates: place.coordinates,
            image: place.image,
          },
        });
        dispatchItineraryUpdated(tripId);
        await refetch();
        showToast.success(t("tripWorkspace.locations.addedToRoute", "{{name}} добавлено в маршрут", { name }));
      } catch {
        skipServerSyncRef.current = false;
        applyRoutePoints(previousIds);
        showToast.error(t("tripWorkspace.locations.saveError", "Не удалось сохранить локации"));
      } finally {
        setSavingRoute(false);
        skipServerSyncRef.current = false;
      }
    } else {
      emitTripSync({
        type: "location:added",
        tripId,
        place: {
          id: place.id,
          name,
          description,
          coordinates: place.coordinates,
          image: place.image,
        },
      });
      showToast.success(t("tripWorkspace.locations.addedToRoute", "{{name}} добавлено в маршрут", { name }));
    }
  };

  const openMaps = (place: CatalogLocation) => {
    window.open(mapsUrl(place.coordinates), "_blank", "noopener,noreferrer");
  };

  const goToRoute = () => router.push(href("route"));
  const goToBudget = () => router.push(href("budget"));
  const goToCalendar = () => router.push(href("calendar"));
  const goToBooking = () => router.push(href("booking"));
  const goToChat = () => router.push(withLocale(`/dashboard/trip/${tripId}`, locale));

  const clearFilters = () => {
    setQuery("");
    setCategoryFilter("all");
  };

  if (!isGuest && !catalogLoaded && !selectedLoaded && (catalogLoading || selectedLoading)) {
    return <TripLocationsSkeleton />;
  }

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{t("tripWorkspace.locations.title", "Интересные места")}</h1>
            {inRouteCount > 0 && (
              <Badge tone="brand" size="sm">
                {t("tripWorkspace.locations.inRouteCount", "{{count}} в маршруте", { count: inRouteCount })}
              </Badge>
            )}
          </div>
          <p className={styles.subtitle}>
            {t("tripWorkspace.locations.subtitle", "Найдите и добавьте лучшие локации в ваш маршрут.")}
          </p>
        </div>

        <div className={styles.headerActions}>
          <div className={styles.searchWrap} data-alesya-target="locations-search">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("tripWorkspace.locations.searchPlaceholder", "Поиск локаций...")}
              iconLeft={<Search size={16} />}
              aria-label={t("tripWorkspace.locations.searchPlaceholder", "Поиск локаций...")}
            />
          </div>
          {inRouteCount > 0 && (
            <Button size="sm" variant="outline" leftIcon={<Route size={15} />} onClick={goToRoute}>
              {t("tripWorkspace.locations.openRoute", "Маршрут")}
            </Button>
          )}
        </div>
      </header>

      <div className={styles.filters} role="tablist" aria-label={t("tripWorkspace.locations.filtersLabel", "Категории")}>
        {LOCATION_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            className={cn(styles.filterBtn, category === item.id && styles.filterBtnActive)}
            onClick={() => setCategoryFilter(item.id)}
          >
            {t(item.labelKey, item.fallback)}
          </button>
        ))}
      </div>

      <div className={cn(styles.grid, pageFetching && styles.gridLoading)}>
        {filtered.map((place, index) => {
          const isAdded = routePointIds.has(place.id);
          const name = catalogDisplayName(place, locale);
          const description = truncateDescription(t(place.descriptionKey, place.description));
          const priceLabel = place.priceKey ? t(place.priceKey, place.price) : place.price;
          const durationLabel = place.durationKey ? t(place.durationKey, place.duration) : place.duration;

          return (
            <article
              key={place.id}
              className={cn(styles.card, isAdded && styles.cardAdded)}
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
                <LocationImage place={place} label={name} />
                <span className={styles.ratingBadge}>
                  <Star size={12} fill="currentColor" aria-hidden />
                  {place.rating.toFixed(1)}
                </span>
                <span className={styles.categoryBadge}>{categoryLabel(place.category, t)}</span>
              </div>

              <div className={styles.cardBody}>
                <h2 className={styles.cardTitle}>{name}</h2>
                <p className={styles.cardDescription}>{description}</p>

                <div className={styles.cardMeta}>
                  <button
                    type="button"
                    className={styles.metaBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      goToBudget();
                      showToast.info(t("tripWorkspace.locations.priceHint", "Стоимость: {{price}}", { price: priceLabel }));
                    }}
                  >
                    <Banknote size={14} aria-hidden />
                    {priceLabel}
                  </button>
                  <button
                    type="button"
                    className={styles.metaBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      goToCalendar();
                      showToast.info(t("tripWorkspace.locations.durationHint", "Время: {{duration}}", { duration: durationLabel }));
                    }}
                  >
                    <Clock size={14} aria-hidden />
                    {durationLabel}
                  </button>
                </div>

                <Button
                  size="sm"
                  variant={isAdded ? "outline" : "secondary"}
                  block
                  leftIcon={isAdded ? <X size={15} /> : <Plus size={15} />}
                  className={cn(styles.addBtn, isAdded && styles.addBtnActive)}
                  data-alesya-target={index === 0 ? "locations-add" : undefined}
                  onClick={(e) => void handleToggleRoute(place, e)}
                  disabled={savingRoute}
                >
                  {isAdded
                    ? t("tripWorkspace.locations.removeFromRoute", "Убрать из маршрута")
                    : t("tripWorkspace.locations.addToRoute", "Добавить в маршрут")}
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      {totalCount > 0 && (
        <nav className={styles.pagination} aria-label={t("tripWorkspace.locations.pagination", "Страницы каталога")}>
          <p className={styles.paginationSummary}>
            {t("tripWorkspace.locations.pageRange", "{{from}}–{{to}} из {{total}}", {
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
              {t("common.back", "Назад")}
            </Button>
            <span className={styles.paginationPage}>
              {t("tripWorkspace.locations.pageOf", "Стр. {{page}} / {{total}}", {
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
              {t("common.next", "Далее")}
            </Button>
          </div>
        </nav>
      )}

      {catalogError && !pageFetching && (
        <div className={styles.empty}>
          <p>{t("tripWorkspace.locations.loadError", "Не удалось загрузить каталог локаций.")}</p>
          <p className={styles.emptyHint}>
            {t("tripWorkspace.locations.loadErrorHint", "Проверьте, что backend запущен: cd server && npm run dev")}
          </p>
          <Button size="sm" variant="primary" onClick={() => void refetchCatalog()}>
            {t("common.retry", "Повторить")}
          </Button>
        </div>
      )}

      {!catalogError && filtered.length === 0 && !pageFetching && (
        <div className={styles.empty}>
          <p>{t("tripWorkspace.locations.noResults", "Ничего не найдено")}</p>
          <Button size="sm" variant="outline" onClick={clearFilters}>
            {t("tripWorkspace.locations.clearFilters", "Сбросить фильтры")}
          </Button>
        </div>
      )}

      <Modal
        open={!!detailPlace}
        onClose={() => setDetailPlace(null)}
        hideCloseButton
        size="sm"
        className={styles.locationModal}
        bodyClassName={styles.locationModalBody}
        footer={
          detailPlace && (
            <div className={styles.sheetFooter}>
              {routePointIds.has(detailPlace.id) ? (
                <>
                  <Button variant="primary" block rightIcon={<ArrowRight size={16} />} onClick={goToRoute}>
                    {t("tripWorkspace.locations.openRoute", "Открыть маршрут")}
                  </Button>
                  <button
                    type="button"
                    className={styles.sheetRemoveLink}
                    onClick={() => void handleToggleRoute(detailPlace)}
                  >
                    {t("tripWorkspace.locations.removeFromRoute", "Убрать из маршрута")}
                  </button>
                </>
              ) : (
                <Button
                  variant="primary"
                  block
                  leftIcon={<Plus size={16} />}
                  onClick={() => {
                    void handleToggleRoute(detailPlace).then(() => setDetailPlace(null));
                  }}
                >
                  {t("tripWorkspace.locations.addToRoute", "Добавить в маршрут")}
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
              <button
                type="button"
                className={styles.sheetClose}
                onClick={() => setDetailPlace(null)}
                aria-label={t("common.close", "Закрыть")}
              >
                <X size={18} />
              </button>
              <div className={styles.sheetHeroBadges}>
                <Badge tone="neutral" size="sm">
                  {categoryLabel(detailPlace.category, t)}
                </Badge>
                <span className={styles.sheetRating}>
                  <Star size={12} fill="currentColor" aria-hidden />
                  {detailPlace.rating.toFixed(1)}
                </span>
              </div>
            </div>

            <div className={styles.sheetContent}>
              <h2 className={styles.sheetTitle}>{catalogDisplayName(detailPlace, locale)}</h2>
              <p className={styles.sheetDescription}>
                {t(detailPlace.descriptionKey, detailPlace.description)}
              </p>

              <div className={styles.sheetStats}>
                <div className={styles.statChip}>
                  <Banknote size={15} aria-hidden />
                  <span>{detailPlace.priceKey ? t(detailPlace.priceKey, detailPlace.price) : detailPlace.price}</span>
                </div>
                <div className={styles.statChip}>
                  <Clock size={15} aria-hidden />
                  <span>
                    {detailPlace.durationKey
                      ? t(detailPlace.durationKey, detailPlace.duration)
                      : detailPlace.duration}
                  </span>
                </div>
              </div>

              <div className={styles.sheetActions}>
                <button type="button" className={styles.sheetAction} onClick={() => openMaps(detailPlace)}>
                  <ExternalLink size={18} />
                  <span>{t("tripWorkspace.locations.openMaps", "На карте")}</span>
                </button>
                {(detailPlace.category === "food" || detailPlace.price.includes("BYN")) && (
                  <button type="button" className={styles.sheetAction} onClick={goToBooking}>
                    <Banknote size={18} />
                    <span>{t("tripWorkspace.locations.bookVisit", "Бронировать")}</span>
                  </button>
                )}
                <button type="button" className={styles.sheetAction} onClick={goToChat}>
                  <MessageSquare size={18} />
                  <span>{t("tripWorkspace.locations.askAlesyaShort", "@Алеся")}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
