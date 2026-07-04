"use client";

import {
  ArrowLeftRight,
  ArrowRight,
  Bus,
  Calendar,
  Car,
  ExternalLink,
  Fuel,
  MapPin,
  Plane,
  Search,
  Sparkles,
  Ticket,
  TrainFront,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Input, Modal } from "@/components/ui";
import modalStyles from "@/components/ui/Modal.module.scss";
import {
  TRANSPORT_MODES,
  formatOfferPrice,
  getDefaultSearch,
  type SavedTransportBooking,
  type TransportMode,
  type TransportOffer,
} from "@/types/tripTransportBooking";
import { generateTransportBookingUrl, transportBookingProviderLabel, transportBookingProviderShortLabel, transportModeLabel } from "@/lib/bookingUrls";
import { formatTransportRouteHint, getTripTransportEndpoints, isBelarusDomesticTrip } from "@/lib/tripTransportRoute";
import { findTransportOfferById, searchTransportOffers } from "@/lib/transportOffers";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useTripBookings } from "@/hooks/useTripWorkspaceSections";
import { TripBookingSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import { buildYandexMapsDirectionsUrl } from "@/lib/yandexMapsRoute";
import styles from "./TripBookingView.module.scss";

interface TripBookingViewProps {
  tripId: string;
}

function modeIcon(mode: TransportMode) {
  if (mode === "flight") return Plane;
  if (mode === "train") return TrainFront;
  return Bus;
}

function OfferCardBody({ offer, compact = false }: { offer: TransportOffer; compact?: boolean }) {
  const { t } = useTranslation();
  const Icon = modeIcon(offer.mode);

  return (
    <div className={cn(styles.offerBody, compact && styles.offerBodyCompact)}>
      <header className={styles.offerHeader}>
        <div className={styles.offerCarrier}>
          <span className={styles.carrierIcon}>
            <Icon size={compact ? 16 : 18} aria-hidden />
          </span>
          <div className={styles.carrierInfo}>
            <p className={styles.carrierName}>{offer.carrier}</p>
            {offer.detailsKey && (
              <p className={styles.carrierMeta}>{t(offer.detailsKey, offer.detailsFallback)}</p>
            )}
            {offer.badgeKey && (
              <Badge tone="neutral" size="sm" className={styles.offerBadge}>
                {t(offer.badgeKey, offer.badgeFallback)}
              </Badge>
            )}
          </div>
        </div>

        <div className={styles.offerPriceBlock}>
          <p className={styles.offerPrice}>{formatOfferPrice(offer.price, offer.currency)}</p>
          <p className={styles.offerPerPerson}>{t("tripWorkspace.booking.perPerson", "за человека")}</p>
        </div>
      </header>

      <div className={styles.offerRoute}>
        <div className={cn(styles.offerTimeBlock, styles.offerTimeBlockDepart)}>
          <span className={styles.offerTime}>{offer.departTime}</span>
          <span className={styles.offerPlace}>{offer.from}</span>
        </div>

        <div className={styles.offerTimeline} aria-hidden>
          <span className={styles.offerDuration}>{offer.duration}</span>
          <div className={styles.offerLineTrack}>
            <span className={styles.offerLineDot} />
            <span className={styles.offerLine} />
            <span className={styles.offerLineDot} />
          </div>
          {offer.direct && (
            <span className={styles.offerDirect}>{t("tripWorkspace.booking.direct", "Без пересадок")}</span>
          )}
        </div>

        <div className={cn(styles.offerTimeBlock, styles.offerTimeBlockArrive)}>
          <span className={styles.offerTime}>{offer.arriveTime}</span>
          <span className={styles.offerPlace}>{offer.to}</span>
        </div>
      </div>
    </div>
  );
}

function SavedTicketsList({
  saved,
  onSelect,
}: {
  saved: SavedTransportBooking[];
  onSelect: (item: SavedTransportBooking) => void;
}) {
  const { t } = useTranslation();

  if (saved.length === 0) {
    return (
      <p className={styles.savedEmpty}>
        {t("tripWorkspace.booking.savedEmpty", "Сохранённых билетов пока нет — выберите вариант в поиске.")}
      </p>
    );
  }

  return (
    <div className={styles.savedList}>
      {saved.map((item) => {
        const Icon = modeIcon(item.mode);
        return (
          <article
            key={item.id}
            role="button"
            tabIndex={0}
            className={styles.savedCard}
            onClick={() => onSelect(item)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(item);
              }
            }}
          >
            <span className={styles.savedIcon}>
              <Icon size={16} aria-hidden />
            </span>
            <div className={styles.savedMain}>
              <p className={styles.savedTitle}>{item.title}</p>
              <p className={styles.savedMeta}>
                {item.date} • {item.details}
              </p>
            </div>
            <div className={styles.savedAside}>
              <Badge tone={item.status === "confirmed" ? "success" : "warning"} size="sm">
                {item.status === "confirmed"
                  ? t("tripWorkspace.booking.statusConfirmed", "Подтверждено")
                  : t("tripWorkspace.booking.statusPending", "Ожидает")}
              </Badge>
              <span className={styles.savedAmount}>{item.amount}</span>
              <span className={styles.savedHint}>
                {t("tripWorkspace.booking.viewDetails", "Подробнее")}
                <ArrowRight size={12} aria-hidden />
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function OfferCard({
  offer,
  onSelect,
  selected,
}: {
  offer: TransportOffer;
  onSelect: (offer: TransportOffer) => void;
  selected: boolean;
}) {
  const { t } = useTranslation();

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(offer);
    }
  };

  return (
    <article
      role="button"
      tabIndex={0}
      className={cn(styles.offerCard, selected && styles.offerCardSelected)}
      onClick={() => onSelect(offer)}
      onKeyDown={handleKeyDown}
      aria-pressed={selected}
    >
      <OfferCardBody offer={offer} />
      <span className={styles.offerAction}>
        {selected
          ? t("tripWorkspace.booking.openSaved", "Открыть")
          : t("tripWorkspace.booking.openSchedule", "К расписанию")}
        <ArrowRight size={14} aria-hidden />
      </span>
    </article>
  );
}

export function TripBookingView({ tripId }: TripBookingViewProps) {
  const { t, i18n } = useTranslation();
  const { isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const { data: apiBookings, isLoading, hasLoaded } = useTripBookings(tripId);

  const [mode, setMode] = useState<TransportMode>("flight");
  const [search, setSearch] = useState(() => getDefaultSearch("flight", trip?.startDate, trip?.endDate, trip));
  const [searchOffers, setSearchOffers] = useState<TransportOffer[]>(() => {
    const defaults = getDefaultSearch("flight", trip?.startDate, trip?.endDate, trip);
    return searchTransportOffers("flight", defaults.from, defaults.to);
  });
  const [hasSearched, setHasSearched] = useState(true);
  const [sortBy, setSortBy] = useState<"price" | "duration">("price");
  const [saved, setSaved] = useState<SavedTransportBooking[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedDetail, setSavedDetail] = useState<SavedTransportBooking | null>(null);
  const [checkoutOffer, setCheckoutOffer] = useState<TransportOffer | null>(null);
  const isCarPreferred = trip?.creationState?.transport?.preferredTransport === "car";
  const roadRoute = useMemo(() => getTripTransportEndpoints(trip, "train"), [trip]);
  const roadCoordinates = useMemo(() => {
    const points = trip?.routePoints ?? [];
    const departure = trip?.creationState?.departureLocation;
    const from = Number.isFinite(departure?.lat) && Number.isFinite(departure?.lng)
      ? { lat: Number(departure?.lat), lng: Number(departure?.lng) }
      : points[0]
        ? { lat: points[0].coordinates[0], lng: points[0].coordinates[1] }
        : null;
    const destination = points[points.length - 1];
    const to = destination
      ? { lat: destination.coordinates[0], lng: destination.coordinates[1] }
      : null;
    return from && to ? { from, to } : null;
  }, [trip]);
  const availableModes = useMemo(
    () => isBelarusDomesticTrip(trip)
      ? TRANSPORT_MODES.filter((tab) => tab.id !== "flight")
      : TRANSPORT_MODES,
    [trip]
  );
  const apiOffers = useMemo(
    () => {
      const offers = apiBookings?.offers;
      return Array.isArray(offers) ? (offers as TransportOffer[]) : [];
    },
    [apiBookings]
  );

  useEffect(() => {
    if (!apiBookings || isGuest) return;
    const nextSaved = (apiBookings.saved ?? []).map((raw) => {
      const item = raw as {
        id?: string;
        offer_id?: string | null;
        transport_mode?: string | null;
        title?: string;
        created_at?: string;
        status?: string;
        amount?: number;
        currency?: TransportOffer["currency"];
        description?: string;
        details?: Record<string, unknown>;
      };
      const details = item.details ?? {};
      const modeFromDetails = details.mode;
      const offerId = String(item.offer_id ?? details.offerId ?? item.id);
      return {
        id: String(item.id),
        offerId,
        mode: (typeof modeFromDetails === "string" ? modeFromDetails : item.transport_mode ?? "bus") as TransportMode,
        title: String(item.title),
        date: String(item.created_at ?? ""),
        status: ((item as { status?: string }).status === "confirmed" ? "confirmed" : "pending") as SavedTransportBooking["status"],
        amount: formatOfferPrice(Number(item.amount ?? 0), item.currency ?? "USD"),
        details: String(item.description ?? details.carrier ?? ""),
      };
    });
    setSaved(nextSaved);
    setSelectedIds(
      new Set(nextSaved.filter((item) => item.status !== "confirmed").map((item) => item.offerId))
    );
  }, [apiBookings, isGuest]);

  useEffect(() => {
    if (availableModes.some((tab) => tab.id === mode)) return;
    setMode(availableModes[0]?.id ?? "train");
  }, [availableModes, mode]);

  useEffect(() => {
    if (!trip) return;
    const defaults = getDefaultSearch(mode, trip.startDate, trip.endDate, trip);
    setSearch(defaults);
    setSearchOffers(
      defaults.from.trim() && defaults.to.trim()
        ? searchTransportOffers(mode, defaults.from, defaults.to)
        : []
    );
    setHasSearched(true);
  }, [
    mode,
    trip?.id,
    trip?.startDate,
    trip?.endDate,
    trip?.creationState?.departureLocation?.city,
    trip?.creationState?.departureLocation?.label,
    trip?.route?.destination,
    trip,
  ]);

  const routeHint = formatTransportRouteHint(search.from, search.to);
  const roadRouteHint = formatTransportRouteHint(roadRoute.from, roadRoute.to);

  const allOffers = useMemo(() => {
    const byId = new Map<string, TransportOffer>();
    for (const offer of [...searchOffers, ...apiOffers]) {
      if (offer.mode === mode) byId.set(offer.id, offer);
    }
    return [...byId.values()];
  }, [apiOffers, mode, searchOffers]);

  const results = useMemo(() => {
    if (sortBy === "duration") {
      return [...allOffers].sort((a, b) => a.duration.localeCompare(b.duration));
    }
    return [...allOffers].sort((a, b) => a.price - b.price);
  }, [allOffers, sortBy]);

  const runSearch = (nextMode: TransportMode, params: typeof search) => {
    if (!params.from.trim() || !params.to.trim()) return [];
    return searchTransportOffers(nextMode, params.from, params.to);
  };

  const switchMode = (next: TransportMode) => {
    setMode(next);
  };

  const swapRoute = () => {
    setSearch((prev) => {
      const next = { ...prev, from: prev.to, to: prev.from };
      setSearchOffers(runSearch(mode, next));
      return next;
    });
    showToast.info(t("tripWorkspace.booking.routeSwapped", "Маршрут поменян местами"));
  };

  const buildSearchUrl = () =>
    generateTransportBookingUrl({
      mode,
      from: search.from,
      to: search.to,
      departDate: search.departDate || undefined,
      returnDate: search.returnDate || undefined,
      passengers: search.passengers,
    });

  const buildBookingUrl = (offer: TransportOffer) =>
    generateTransportBookingUrl({
      mode: offer.mode,
      from: search.from.trim() || offer.from,
      to: search.to.trim() || offer.to,
      departDate: search.departDate || undefined,
      returnDate: search.returnDate || undefined,
      passengers: search.passengers,
    });

  const openExternalSearch = (url: string | null) => {
    if (!url) {
      showToast.error(t("tripWorkspace.booking.linkError", "Не удалось построить ссылку"));
      return false;
    }
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  };

  const handleSearch = () => {
    if (!search.from.trim() || !search.to.trim()) {
      showToast.error(t("tripWorkspace.booking.fillRoute", "Укажите пункт отправления и назначения"));
      return;
    }
    setHasSearched(true);
    const offers = runSearch(mode, search);
    setSearchOffers(offers);
    showToast.success(
      t("tripWorkspace.booking.resultsFound", "Найдено {{count}} вариантов для группы", { count: offers.length })
    );
  };

  const openCheckout = (offer: TransportOffer) => setCheckoutOffer(offer);
  const closeCheckout = () => setCheckoutOffer(null);

  const handleGoExternal = (offer: TransportOffer) => {
    if (openExternalSearch(buildBookingUrl(offer))) closeCheckout();
  };

  const handleSelectOffer = (offer: TransportOffer) => {
    openCheckout(offer);
  };

  const handleEmptyResults = () => {
    const nextSearch = getDefaultSearch(mode, trip?.startDate, trip?.endDate, trip);
    setSearch(nextSearch);
    setSearchOffers(runSearch(mode, nextSearch));
    setHasSearched(true);
    showToast.info(
      t("tripWorkspace.booking.emptySuggest", "Подобрали маршрут {{route}} — измените города при необходимости", {
        route: formatTransportRouteHint(nextSearch.from, nextSearch.to),
      })
    );
  };

  const handleAlesya = () => {
    showToast.info(t("tripWorkspace.booking.alesyaSearching", "Алеся ищет лучшие варианты…"));
  };

  const savedOffer = savedDetail
    ? allOffers.find((offer) => offer.id === savedDetail.offerId)
      ?? findTransportOfferById(savedDetail.offerId, savedDetail.mode, search.from, search.to)
    : undefined;
  const checkoutUrl = checkoutOffer ? buildBookingUrl(checkoutOffer) : buildSearchUrl();
  const searchUrl = buildSearchUrl();

  if (!isGuest && isLoading && !hasLoaded) {
    return <TripBookingSkeleton />;
  }

  if (isCarPreferred) {
    const mapsUrl = roadCoordinates
      ? buildYandexMapsDirectionsUrl(roadCoordinates.from, roadCoordinates.to, "auto")
      : null;
    const fuelUrl = `https://yandex.by/maps/?${new URLSearchParams({
      text: `АЗС по пути ${roadRoute.from} ${roadRoute.to}`,
    }).toString()}`;
    const serviceUrl = `https://yandex.ru/maps/?${new URLSearchParams({
      text: `gas station between ${roadRoute.from} and ${roadRoute.to}`,
    }).toString()}`;

    return (
      <div className={styles.root} data-trip-id={tripId}>
        <header className={styles.header}>
          <div className={styles.headerText}>
            <h1 className={styles.title}>{t("tripWorkspace.booking.carTitle", "Маршрут на авто")}</h1>
            <p className={styles.subtitle}>
              {t(
                "tripWorkspace.booking.carSubtitle",
                "Для поездки на машине билеты не нужны. Сохраняем полезные дорожные действия: маршрут, АЗС и сервисы по пути."
              )}
            </p>
          </div>
        </header>

        <section className={styles.carPlanCard}>
          <div className={styles.carPlanIcon}>
            <Car size={24} aria-hidden />
          </div>
          <div className={styles.carPlanMain}>
            <span className={styles.carPlanEyebrow}>
              {t("tripWorkspace.booking.carMode", "Выбран личный автомобиль")}
            </span>
            <h2>{roadRouteHint}</h2>
            <p>
              {t(
                "tripWorkspace.booking.carHint",
                "Блок бронирования транспорта скрыт, чтобы не предлагать автобусы или поезда для автомобильного маршрута."
              )}
            </p>
          </div>
        </section>

        <section className={styles.carActionsGrid} aria-label={t("tripWorkspace.booking.carActions", "Действия для дороги")}>
          <button type="button" className={styles.carActionCard} disabled={!mapsUrl} onClick={() => mapsUrl && openExternalSearch(mapsUrl)}>
            <span className={styles.carActionIcon}><MapPin size={18} aria-hidden /></span>
            <strong>{t("tripWorkspace.booking.openRoadRoute", "Открыть маршрут")}</strong>
            <span>{t("tripWorkspace.booking.openRoadRouteSub", "Yandex Maps, driving route")}</span>
          </button>
          <button type="button" className={styles.carActionCard} onClick={() => openExternalSearch(fuelUrl)}>
            <span className={styles.carActionIcon}><Fuel size={18} aria-hidden /></span>
            <strong>{t("tripWorkspace.booking.findFuel", "АЗС по пути")}</strong>
            <span>{t("tripWorkspace.booking.findFuelSub", "Поиск в Яндекс Картах")}</span>
          </button>
          <button type="button" className={styles.carActionCard} onClick={() => openExternalSearch(serviceUrl)}>
            <span className={styles.carActionIcon}><ExternalLink size={18} aria-hidden /></span>
            <strong>{t("tripWorkspace.booking.roadServices", "Сервисы рядом")}</strong>
            <span>{t("tripWorkspace.booking.roadServicesSub", "Топливо, кафе, помощь")}</span>
          </button>
        </section>

        <aside className={styles.alesyaBubble}>
          <div className={styles.alesyaAvatar}>
            <Sparkles size={14} />
          </div>
          <div className={styles.alesyaContent}>
            <p>
              {t(
                "tripWorkspace.booking.carAlesyaHint",
                "Могу подсказать, где сделать остановку, заправиться и поесть по маршруту {{route}}.",
                { route: roadRouteHint }
              )}
            </p>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("tripWorkspace.booking.title", "Бронирование транспорта")}</h1>
          <p className={styles.subtitle}>
            {t("tripWorkspace.booking.subtitle", "Самолёты, поезда и автобусы — найдите и сохраните билеты для группы.")}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Ticket size={15} />}
            data-alesya-target="booking-saved"
            onClick={() => setSavedOpen(true)}
          >
            {saved.length > 0
              ? t("tripWorkspace.booking.myTicketsCount", "Мои билеты ({{count}})", { count: saved.length })
              : t("tripWorkspace.booking.myTickets", "Мои билеты")}
          </Button>
        </div>
      </header>

      <div className={styles.modeTabs} role="tablist" aria-label={t("tripWorkspace.booking.modeLabel", "Тип транспорта")}>
        {availableModes.map((tab) => {
          const Icon = modeIcon(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              className={cn(styles.modeTab, mode === tab.id && styles.modeTabActive)}
              onClick={() => switchMode(tab.id)}
            >
              <Icon size={18} aria-hidden />
              {t(tab.labelKey, tab.fallback)}
            </button>
          );
        })}
      </div>

      <section className={styles.searchCard} data-alesya-target="booking-search">
        <div className={styles.searchGrid}>
          <Input
            label={t("tripWorkspace.booking.from", "Откуда")}
            value={search.from}
            onChange={(e) => setSearch((s) => ({ ...s, from: e.target.value }))}
            iconLeft={<MapPin size={15} />}
          />
          <div className={styles.swapWrap}>
            <button type="button" className={styles.swapBtn} onClick={swapRoute} aria-label={t("tripWorkspace.booking.swap", "Поменять местами")}>
              <ArrowLeftRight size={16} />
            </button>
          </div>
          <Input
            label={t("tripWorkspace.booking.to", "Куда")}
            value={search.to}
            onChange={(e) => setSearch((s) => ({ ...s, to: e.target.value }))}
            iconLeft={<MapPin size={15} />}
          />
          <Input
            label={t("tripWorkspace.booking.departDate", "Дата отправления")}
            type="date"
            value={search.departDate}
            onChange={(e) => setSearch((s) => ({ ...s, departDate: e.target.value }))}
            iconLeft={<Calendar size={15} />}
          />
          {mode === "flight" && (
            <Input
              label={t("tripWorkspace.booking.returnDate", "Обратно")}
              type="date"
              value={search.returnDate}
              onChange={(e) => setSearch((s) => ({ ...s, returnDate: e.target.value }))}
              iconLeft={<Calendar size={15} />}
            />
          )}
          <Input
            label={t("tripWorkspace.booking.passengers", "Пассажиры")}
            type="number"
            min={1}
            max={9}
            value={String(search.passengers)}
            onChange={(e) => setSearch((s) => ({ ...s, passengers: Number(e.target.value) || 1 }))}
            iconLeft={<Users size={15} />}
          />
        </div>

        <div className={styles.searchActions}>
          <Button size="md" variant="primary" leftIcon={<Search size={16} />} onClick={handleSearch}>
            {t("tripWorkspace.booking.search", "Найти билеты")}
          </Button>
          <Button
            size="md"
            variant="outline"
            leftIcon={<ExternalLink size={16} />}
            onClick={() => openExternalSearch(searchUrl)}
            disabled={!search.from.trim() || !search.to.trim()}
          >
            {t("tripWorkspace.booking.openBookingSearch", "Открыть {{provider}}", {
              provider: transportBookingProviderLabel(mode, i18n.language),
            })}
          </Button>
        </div>
        <p className={styles.searchHint}>
          {t(
            "tripWorkspace.booking.demoHint",
            "Примеры ниже — для планирования группы. Расписание и оформление билетов на {{provider}}.",
            { provider: transportBookingProviderLabel(mode, i18n.language) }
          )}
        </p>
      </section>

      {hasSearched && (
        <section className={styles.resultsSection}>
            <div className={styles.resultsHeader}>
            <div className={styles.resultsSummary}>
              <h2>{t("tripWorkspace.booking.results", "Доступные варианты")}</h2>
              <p>
                {search.from} → {search.to}
                {search.departDate ? ` · ${search.departDate}` : ""}
              </p>
            </div>
            <div className={styles.sortRow}>
              <span>{t("tripWorkspace.booking.sort", "Сортировка")}:</span>
              <button
                type="button"
                className={cn(styles.sortBtn, sortBy === "price" && styles.sortBtnActive)}
                onClick={() => setSortBy("price")}
              >
                {t("tripWorkspace.booking.sortPrice", "Дешевле")}
              </button>
              <button
                type="button"
                className={cn(styles.sortBtn, sortBy === "duration" && styles.sortBtnActive)}
                onClick={() => setSortBy("duration")}
              >
                {t("tripWorkspace.booking.sortDuration", "Быстрее")}
              </button>
            </div>
          </div>

          {results.length > 0 ? (
            <div className={styles.offerList}>
              {results.map((offer) => (
                <OfferCard
                  key={offer.id}
                  offer={offer}
                  selected={selectedIds.has(offer.id)}
                  onSelect={handleSelectOffer}
                />
              ))}
            </div>
          ) : (
            <button type="button" className={styles.empty} onClick={handleEmptyResults}>
              <span>{t("tripWorkspace.booking.noResults", "Нет вариантов по этому маршруту")}</span>
              <span className={styles.emptyHint}>
                {t("tripWorkspace.booking.emptyHint", "Нажмите, чтобы подобрать маршрут")}
              </span>
            </button>
          )}
        </section>
      )}

      <aside
        role="button"
        tabIndex={0}
        className={styles.alesyaBubble}
        onClick={handleAlesya}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleAlesya();
          }
        }}
      >
        <div className={styles.alesyaAvatar}>
          <Sparkles size={14} />
        </div>
        <div className={styles.alesyaContent}>
          <p>
            {t(
              "tripWorkspace.booking.alesyaHint",
              "Могу сравнить рейсы {{route}} и предложить оптимальное время для всей группы.",
              { route: routeHint }
            )}
          </p>
          <span className={styles.alesyaAction}>
            {t("tripWorkspace.booking.alesyaAction", "Подобрать для группы")}
            <ArrowRight size={14} aria-hidden />
          </span>
        </div>
      </aside>

      <Modal
        open={savedOpen}
        onClose={() => setSavedOpen(false)}
        title={t("tripWorkspace.booking.myTickets", "Мои билеты")}
        subtitle={
          saved.length > 0
            ? t("tripWorkspace.booking.savedTitle", "Билеты поездки")
            : undefined
        }
        size="md"
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
      >
        <SavedTicketsList
          saved={saved}
          onSelect={(item) => {
            setSavedOpen(false);
            setSavedDetail(item);
          }}
        />
      </Modal>

      <Modal
        open={savedDetail !== null}
        onClose={() => setSavedDetail(null)}
        title={savedDetail?.title}
        subtitle={savedDetail?.date}
        size="sm"
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
        footerClassName={modalStyles.footerCompact}
        footer={
          savedDetail ? (
            <div className={cn(styles.modalFooter, styles.modalFooterCompact)}>
              <Button size="sm" variant="ghost" onClick={() => setSavedDetail(null)}>
                {t("common.close", "Закрыть")}
              </Button>
              <div className={styles.modalFooterEnd}>
                {savedOffer && (
                  <Button
                    size="sm"
                    variant="outline"
                    block
                    leftIcon={<ExternalLink size={14} />}
                    onClick={() => {
                      setSavedDetail(null);
                      openCheckout(savedOffer);
                    }}
                  >
                    {t("tripWorkspace.booking.openProvider", "Перейти на {{provider}}", {
                      provider: transportBookingProviderShortLabel(savedOffer.mode, i18n.language),
                    })}
                  </Button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {savedDetail && (
          <div className={styles.savedDetailBody}>
            <div className={styles.savedDetailHead}>
              <Badge tone={savedDetail.status === "confirmed" ? "success" : "warning"} size="sm">
                {savedDetail.status === "confirmed"
                  ? t("tripWorkspace.booking.statusConfirmed", "Подтверждено")
                  : t("tripWorkspace.booking.statusPending", "Ожидает")}
              </Badge>
              <p className={styles.modalPrice}>{savedDetail.amount}</p>
            </div>
            <p className={styles.modalMeta}>{savedDetail.details}</p>
          </div>
        )}
      </Modal>

      <Modal
        open={checkoutOffer !== null}
        onClose={closeCheckout}
        size="sm"
        className={styles.checkoutModal}
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
        footerClassName={modalStyles.footerCompact}
        title={
          checkoutOffer
            ? `${transportModeLabel(checkoutOffer.mode, i18n.language)} · ${checkoutOffer.from} → ${checkoutOffer.to}`
            : undefined
        }
        subtitle={checkoutOffer?.carrier}
        footer={
          checkoutOffer ? (
            <div className={cn(styles.modalFooter, styles.modalFooterCompact)}>
              <div className={styles.modalFooterEnd}>
                <Button
                  size="sm"
                  variant="outline"
                  block
                  leftIcon={<ExternalLink size={14} />}
                  onClick={() => handleGoExternal(checkoutOffer)}
                >
                  {t("tripWorkspace.booking.openProvider", "Перейти на {{provider}}", {
                    provider: transportBookingProviderShortLabel(checkoutOffer.mode, i18n.language),
                  })}
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {checkoutOffer && (
          <div className={styles.checkoutBody}>
            <article className={styles.checkoutOfferPreview}>
              <OfferCardBody offer={checkoutOffer} compact />
            </article>

            <div className={styles.checkoutLinkBlock}>
              <span className={styles.checkoutLinkLabel}>
                {t("tripWorkspace.booking.externalLinkLabel", "Ссылка для перехода")}
              </span>
              {checkoutUrl ? (
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.checkoutLink}
                  title={checkoutUrl}
                >
                  {checkoutUrl.replace(/^https:\/\//, "")}
                </a>
              ) : (
                <p className={styles.checkoutLinkError}>
                  {t("tripWorkspace.booking.linkError", "Не удалось построить ссылку")}
                </p>
              )}
              <p className={styles.checkoutHint}>
                {t(
                  "tripWorkspace.booking.checkoutHint",
                  "Откроем сайт бронирования или расписания. Проверка расписания и оформление билетов происходят на внешней странице.",
                  {
                    provider: checkoutOffer
                      ? transportBookingProviderLabel(checkoutOffer.mode, i18n.language)
                      : "",
                  }
                )}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
