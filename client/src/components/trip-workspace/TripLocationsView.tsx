"use client";

import {
  ArrowRight,
  Banknote,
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
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Badge, Button, Input, Modal, SafeImage } from "@/components/ui";
import {
  CATALOG_LOCATIONS,
  LOCATION_CATEGORIES,
  type CatalogLocation,
  type LocationCategory,
} from "@/mocks/tripLocationsCatalogMock";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { saveLocationSelections, useLocationCatalog, useTripLocations } from "@/hooks/useTripWorkspaceSections";
import { TripLocationsSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripLocationsView.module.scss";

interface TripLocationsViewProps {
  tripId: string;
}

function categoryLabel(category: CatalogLocation["category"], t: TFunction) {
  const item = LOCATION_CATEGORIES.find((c) => c.id === category);
  return item ? t(item.labelKey, item.fallback) : category;
}

function mapsUrl(coords: [number, number]): string {
  return `https://www.google.com/maps/search/?api=1&query=${coords[0]},${coords[1]}`;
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
    <SafeImage
      src={place.image}
      alt={label}
      className={variant === "hero" ? styles.heroImage : styles.cardImage}
      fallbackClassName={cn(
        styles.cardImageFallback,
        variant === "hero" && styles.heroImageFallback,
        styles[`fallback_${place.category}`]
      )}
      fallback={<MapPin size={variant === "hero" ? 36 : 28} aria-hidden />}
      loading={variant === "hero" ? "eager" : "lazy"}
      referrerPolicy="no-referrer"
    />
  );
}

export function TripLocationsView({ tripId }: TripLocationsViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { isGuest } = useAuthStore();

  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const setRoutePoints = useTripsStore((s) => s.setRoutePoints);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<LocationCategory>("all");
  const [detailPlace, setDetailPlace] = useState<CatalogLocation | null>(null);
  const { data: catalogData, isLoading: catalogLoading, hasLoaded: catalogLoaded } = useLocationCatalog(category);
  const { data: tripLocations, isLoading: selectedLoading, hasLoaded: selectedLoaded, refetch } = useTripLocations(tripId);
  const catalogLocations = useMemo(
    () => (catalogData && Array.isArray(catalogData) ? (catalogData as CatalogLocation[]) : isGuest ? CATALOG_LOCATIONS : []),
    [catalogData, isGuest]
  );

  const href = useCallback(
    (section: string, queryStr?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${queryStr ? `?${queryStr}` : ""}`, locale),
    [locale, tripId]
  );

  const routePointIds = useMemo(
    () => new Set((trip?.routePoints ?? []).map((p) => p.id)),
    [trip?.routePoints]
  );

  useEffect(() => {
    if (!tripLocations || isGuest) return;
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

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return catalogLocations.filter((place) => {
      const matchesCategory = category === "all" || place.category === category;
      if (!matchesCategory) return false;
      if (!normalized) return true;
      const name = t(place.nameKey, place.name).toLowerCase();
      const description = t(place.descriptionKey, place.description).toLowerCase();
      return name.includes(normalized) || description.includes(normalized);
    });
  }, [catalogLocations, category, query, t]);

  const inRouteCount = routePointIds.size;

  const persistRoutePoints = (ids: Set<string>) => {
    const points = catalogLocations.filter((p) => ids.has(p.id)).map((p) => ({
      id: p.id,
      name: t(p.nameKey, p.name),
      coordinates: p.coordinates,
      description: t(p.descriptionKey, p.description),
      estimatedTime: p.durationKey ? t(p.durationKey, p.duration) : p.duration,
    }));
    setRoutePoints(tripId, points);
  };

  const handleToggleRoute = (place: CatalogLocation, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const name = t(place.nameKey, place.name);
    const next = new Set(routePointIds);

    if (next.has(place.id)) {
      next.delete(place.id);
      persistRoutePoints(next);
      if (!isGuest) {
        void saveLocationSelections(tripId, [...next]).then(() => refetch()).catch(() => {
          showToast.error(t("tripWorkspace.locations.saveError", "Не удалось сохранить локации"));
        });
      }
      showToast.info(t("tripWorkspace.locations.removedFromRoute", "{{name}} убрано из маршрута", { name }));
      return;
    }

    next.add(place.id);
    persistRoutePoints(next);
    if (!isGuest) {
      void saveLocationSelections(tripId, [...next]).then(() => refetch()).catch(() => {
        showToast.error(t("tripWorkspace.locations.saveError", "Не удалось сохранить локации"));
      });
    }
    showToast.success(t("tripWorkspace.locations.addedToRoute", "{{name}} добавлено в маршрут", { name }));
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

  if (!isGuest && (catalogLoading || selectedLoading) && (!catalogLoaded || !selectedLoaded)) {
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

      <div className={styles.grid}>
        {filtered.map((place, index) => {
          const isAdded = routePointIds.has(place.id);
          const name = t(place.nameKey, place.name);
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
                <p className={styles.cardDescription}>{t(place.descriptionKey, place.description)}</p>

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
                  onClick={(e) => handleToggleRoute(place, e)}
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

      {filtered.length === 0 && (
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
                    onClick={() => handleToggleRoute(detailPlace)}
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
                    handleToggleRoute(detailPlace);
                    setDetailPlace(null);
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
                label={t(detailPlace.nameKey, detailPlace.name)}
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
              <h2 className={styles.sheetTitle}>{t(detailPlace.nameKey, detailPlace.name)}</h2>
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
