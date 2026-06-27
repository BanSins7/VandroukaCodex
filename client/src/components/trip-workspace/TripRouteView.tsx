"use client";

import dynamic from "next/dynamic";
import {
  Bus,
  Car,
  Download,
  ExternalLink,
  Footprints,
  ImagePlus,
  MoreHorizontal,
  Plane,
  Plus,
  Sparkles,
  Ticket,
  Train,
  Trash2,
  Utensils,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Avatar, AvatarGroup, Badge, Button, Input, Modal, SafeImage } from "@/components/ui";
import {
  DEFAULT_ROUTE_PLAN,
  LEG_MODE_OPTIONS,
  applyLegModeOption,
  bookingsForLegMode,
  findRouteBooking,
  type RouteLeg,
  type RouteLegMode,
  type RouteStop,
} from "@/mocks/tripRouteMock";
import { exportTripRoutePlanToPDF } from "@/lib/pdfExport";
import { formatDisplayDate } from "@/lib/dateUtils";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useTripRoute } from "@/hooks/useTripWorkspaceSections";
import { TripRouteSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripRouteView.module.scss";

const TripRouteMap = dynamic(
  () => import("./TripRouteMap").then((m) => ({ default: m.TripRouteMap })),
  { ssr: false, loading: () => <div className={styles.mapLoading}>Загрузка карты…</div> }
);

interface TripRouteViewProps {
  tripId: string;
}

function legModeIcon(mode: RouteLegMode) {
  switch (mode) {
    case "bus":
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

function legModeLabel(mode: RouteLegMode, t: TFunction) {
  switch (mode) {
    case "bus":
      return t("tripWorkspace.route.bus", "Автобус");
    case "train":
      return t("tripWorkspace.route.train", "Поезд");
    case "flight":
      return t("tripWorkspace.route.flight", "Самолёт");
    case "walk":
      return t("tripWorkspace.route.walk", "Пешком");
    default:
      return t("tripWorkspace.route.drive", "На авто");
  }
}

function tagIcon(id: string) {
  if (id === "tickets") return Ticket;
  if (id === "lunch" || id === "dinner") return Utensils;
  return null;
}

function formatDayTime(
  day: number,
  time: string,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  return t("tripWorkspace.route.dayTime", {
    defaultValue: "День {{day}} • {{time}}",
    day,
    time,
  });
}

function mapsUrl(stop: RouteStop): string {
  const [lat, lng] = stop.coordinates;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function TripRouteView({ tripId }: TripRouteViewProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { user, isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const { data: apiRoute, isLoading, hasLoaded } = useTripRoute(tripId);

  const [stops, setStops] = useState<RouteStop[]>(() =>
    isGuest ? DEFAULT_ROUTE_PLAN.stops.map((s) => ({ ...s })) : []
  );
  const [legs, setLegs] = useState<RouteLeg[]>(() =>
    isGuest ? DEFAULT_ROUTE_PLAN.legs.map((leg) => ({ ...leg })) : []
  );

  useEffect(() => {
    if (!apiRoute || isGuest) return;
    const nextStops = (apiRoute.stops as RouteStop[]) ?? [];
    setStops(nextStops);
    setLegs((apiRoute.legs as RouteLeg[]) ?? []);
    setActiveStopId((current) => current ?? nextStops[0]?.id ?? null);
    setStopTimes(Object.fromEntries(nextStops.map((s) => [s.id, s.time])));
  }, [apiRoute, isGuest]);

  const [legPickerIndex, setLegPickerIndex] = useState<number | null>(null);
  const [activeStopId, setActiveStopId] = useState<string | null>(
    isGuest ? DEFAULT_ROUTE_PLAN.stops[0]?.id ?? null : null
  );
  const [startedStopId, setStartedStopId] = useState<string | null>(null);
  const [stopTimes, setStopTimes] = useState<Record<string, string>>(() =>
    isGuest ? Object.fromEntries(DEFAULT_ROUTE_PLAN.stops.map((s) => [s.id, s.time])) : {}
  );
  const [stopPhotos, setStopPhotos] = useState<Record<string, string>>({});
  const [alesyaDismissed, setAlesyaDismissed] = useState(false);
  const [menuStop, setMenuStop] = useState<RouteStop | null>(null);
  const [editTimeStop, setEditTimeStop] = useState<RouteStop | null>(null);
  const [draftTime, setDraftTime] = useState("");
  const [photoStopId, setPhotoStopId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const mapPanelRef = useRef<HTMLElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const href = useCallback(
    (section: string, query?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${query ? `?${query}` : ""}`, locale),
    [locale, tripId]
  );

  const participants = useMemo(
    () => [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you", "Вы"), avatar: user?.avatar },
      ...(trip?.members ?? []).filter((m) => m.id !== user?.id),
    ],
    [trip?.members, user?.avatar, user?.id, user?.name, t]
  );

  const handleAddStop = () => {
    router.push(href("locations"));
  };

  const handleOpenGroup = () => {
    router.push(href("group"));
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const dateRange =
        trip?.startDate && trip?.endDate
          ? `${formatDisplayDate(trip.startDate, i18n.language)} – ${formatDisplayDate(trip.endDate, i18n.language)}`
          : undefined;

      await exportTripRoutePlanToPDF(
        {
          tripName: trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка"),
          dateRange,
          stops: stops.map((stop) => ({
            day: stop.day,
            time: stopTimes[stop.id] ?? stop.time,
            name: stop.name,
            description: stop.description,
            tags: stop.tags.map((tag) => t(tag.labelKey, tag.fallback)),
          })),
          legs: legs,
        },
        mapPanelRef.current,
        i18n.language
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleStartStop = (stop: RouteStop) => {
    setStartedStopId(stop.id);
    setActiveStopId(stop.id);
    showToast.success(
      t("tripWorkspace.route.started", "Маршрут начат — первая остановка: {{name}}", { name: stop.name })
    );
    window.open(mapsUrl(stop), "_blank", "noopener,noreferrer");
  };

  const handleTagClick = (tagId: string, stop: RouteStop) => {
    switch (tagId) {
      case "tickets":
        router.push(href("booking"));
        break;
      case "lunch":
        router.push(href("locations", "category=food"));
        break;
      case "dinner":
        router.push(href("booking"));
        break;
      case "walk":
        setActiveStopId(stop.id);
        showToast.info(t("tripWorkspace.route.walkHint", "Пешая прогулка — смотрите детали на карте"));
        break;
      default:
        break;
    }
  };

  const handleLegClick = (index: number) => {
    setLegPickerIndex(index);
  };

  const applyLegSelection = (mode: RouteLegMode, bookedBookingId?: string) => {
    if (legPickerIndex == null) return;
    const leg = legs[legPickerIndex];
    if (!leg) return;
    const option = LEG_MODE_OPTIONS[leg.id]?.find((o) => o.mode === mode);
    if (!option) return;
    setLegs((prev) =>
      prev.map((item, i) =>
        i === legPickerIndex ? applyLegModeOption(item, option, bookedBookingId) : item
      )
    );
    setLegPickerIndex(null);
    showToast.success(t("tripWorkspace.route.transportUpdated", "Транспорт обновлён"));
  };

  const openBookingForLeg = () => {
    setLegPickerIndex(null);
    router.push(href("booking"));
  };

  const handleFindLunch = () => {
    setAlesyaDismissed(true);
    router.push(href("locations", "category=food"));
    showToast.success(t("tripWorkspace.route.findLunchDone", "Подобрали места для обеда рядом с Миром"));
  };

  const openPhotoPicker = (stopId: string) => {
    setPhotoStopId(stopId);
    photoInputRef.current?.click();
  };

  const handlePhotoSelected = (file: File | undefined) => {
    if (!file || !photoStopId) return;
    if (!file.type.startsWith("image/")) {
      showToast.error(t("tripWorkspace.route.photoInvalid", "Выберите изображение"));
      return;
    }
    const url = URL.createObjectURL(file);
    setStopPhotos((prev) => {
      if (prev[photoStopId]) URL.revokeObjectURL(prev[photoStopId]);
      return { ...prev, [photoStopId]: url };
    });
    showToast.success(t("tripWorkspace.route.photoAdded", "Фото добавлено"));
    setPhotoStopId(null);
  };

  const openEditTime = (stop: RouteStop) => {
    setMenuStop(null);
    setEditTimeStop(stop);
    setDraftTime(stopTimes[stop.id] ?? stop.time);
  };

  const saveStopTime = () => {
    if (!editTimeStop || !draftTime.trim()) return;
    setStopTimes((prev) => ({ ...prev, [editTimeStop.id]: draftTime.trim() }));
    setEditTimeStop(null);
    showToast.success(t("tripWorkspace.route.timeSaved", "Время обновлено"));
  };

  const removeStopFromRoute = (stop: RouteStop) => {
    setMenuStop(null);
    showToast.info(
      t("tripWorkspace.route.stopRemoved", "{{name}} убрано из маршрута (демо)", { name: stop.name })
    );
  };

  if (!isGuest && isLoading && !hasLoaded) {
    return <TripRouteSkeleton />;
  }

  const renderStopCard = (stop: RouteStop, index: number) => {
    const isActive = stop.id === activeStopId;
    const displayTime = stopTimes[stop.id] ?? stop.time;
    const photoSrc = stopPhotos[stop.id] ?? stop.image;
    const stopNumber = String(index + 1).padStart(2, "0");

    return (
      <article
        key={stop.id}
        className={cn(
          styles.stopCard,
          isActive && styles.stopCardActive,
          startedStopId === stop.id && styles.stopCardStarted
        )}
        onClick={() => setActiveStopId(stop.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setActiveStopId(stop.id);
          }
        }}
        tabIndex={0}
        role="button"
        aria-pressed={isActive}
      >
        {photoSrc ? (
          <div className={styles.stopImageWrap}>
            <SafeImage
              src={photoSrc}
              alt={stop.name}
              fill
              className={styles.stopImage}
              loading="eager"
            />
            <span className={styles.stopIndex}>{stopNumber}</span>
          </div>
        ) : (
          <div className={styles.stopImageFallback}>
            <span className={styles.stopIndex}>{stopNumber}</span>
            <button
              type="button"
              className={styles.addPhotoInline}
              onClick={(e) => {
                e.stopPropagation();
                openPhotoPicker(stop.id);
              }}
            >
              <ImagePlus size={15} aria-hidden />
              {t("tripWorkspace.route.addPhoto", "Добавить фото")}
            </button>
          </div>
        )}

        <div className={styles.stopCardBody}>
          <div className={styles.stopCardTop}>
            <span className={styles.stopMeta}>{formatDayTime(stop.day, displayTime, t)}</span>
            <div className={styles.stopTopActions}>
              {stop.showStart ? (
                <Button
                  size="sm"
                  variant={startedStopId === stop.id ? "outline" : "primary"}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleStartStop(stop);
                  }}
                >
                  {startedStopId === stop.id
                    ? t("tripWorkspace.route.startedLabel", "В пути")
                    : t("tripWorkspace.route.start", "Старт")}
                </Button>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.iconAction}
                    aria-label={t("tripWorkspace.route.openInMaps", "Открыть в картах")}
                    onClick={(e) => {
                      e.stopPropagation();
                      window.open(mapsUrl(stop), "_blank", "noopener,noreferrer");
                    }}
                  >
                    <ExternalLink size={14} />
                  </button>
                  <button
                    type="button"
                    className={styles.menuBtn}
                    aria-label={t("common.more", "Ещё")}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuStop(stop);
                    }}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                </>
              )}
            </div>
          </div>

          <h3 className={styles.stopName}>{stop.name}</h3>
          <p className={styles.stopDescription}>{stop.description}</p>

          {stop.tags.length > 0 && (
            <div className={styles.tags}>
              {stop.tags.map((tag) => {
                const Icon = tagIcon(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    className={styles.tagBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTagClick(tag.id, stop);
                    }}
                  >
                    <Badge tone={tag.tone ?? "neutral"} size="sm">
                      {Icon && <Icon size={12} aria-hidden />}
                      {t(tag.labelKey, tag.fallback)}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className={styles.root}>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className={styles.hiddenFile}
        onChange={(e) => {
          handlePhotoSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <header className={styles.header}>
        <div className={styles.headerMain}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{t("tripWorkspace.route.title", "План маршрута")}</h1>
            <Badge tone="brand" size="sm">
              {t("tripWorkspace.route.stopsCount", "{{count}} остановок", { count: stops.length })}
            </Badge>
          </div>
          <p className={styles.subtitle}>
            {trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка")}
            {" · "}
            {t("tripWorkspace.route.sharedWithGroup", "Общий для группы")}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.participantsBtn} onClick={handleOpenGroup} aria-label={t("tripWorkspace.route.openGroup", "Участники группы")}>
            <AvatarGroup max={4}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="sm" />
              ))}
            </AvatarGroup>
          </button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download size={15} />}
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
          >
            {t("tripWorkspace.route.exportPdf", "PDF")}
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus size={15} />}
            data-alesya-target="route-add-stop"
            onClick={handleAddStop}
          >
            {t("tripWorkspace.route.addStop", "Добавить остановку")}
          </Button>
        </div>
      </header>

      <div className={styles.body}>
        <section
          className={styles.timeline}
          data-alesya-target="route-timeline"
          aria-label={t("tripWorkspace.route.timeline", "Остановки маршрута")}
        >
          <div className={styles.timelineInner}>
            {stops.length === 0 && (
              <div className={styles.stopImageFallback}>
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Plus size={15} />}
                  onClick={handleAddStop}
                >
                  {t("tripWorkspace.route.addFirstStop", "Добавить первую остановку")}
                </Button>
              </div>
            )}
            {stops.map((stop, index) => (
              <div key={stop.id} className={styles.timelineItem}>
                <div className={styles.timelineRail} aria-hidden>
                  <span className={cn(styles.timelineDot, stop.id === activeStopId && styles.timelineDotActive)} />
                  {index < stops.length - 1 && <span className={styles.timelineLine} />}
                </div>

                <div className={styles.timelineContent}>
                  {renderStopCard(stop, index)}
                  {legs[index] && (() => {
                    const leg = legs[index];
                    const LegIcon = legModeIcon(leg.mode);
                    const booking = findRouteBooking(leg.bookedBookingId);
                    return (
                      <button
                        type="button"
                        className={cn(styles.leg, booking && styles.legBooked)}
                        data-mode={leg.mode}
                        onClick={() => handleLegClick(index)}
                      >
                        <span className={styles.legIcon} aria-hidden>
                          <LegIcon size={15} />
                        </span>
                        <span className={styles.legMain}>
                          <span className={styles.legTitle}>{legModeLabel(leg.mode, t)}</span>
                          <span className={styles.legMeta}>
                            {leg.duration}
                            {leg.distance ? ` · ${leg.distance}` : ""}
                            {leg.via
                              ? ` · ${t("tripWorkspace.route.via", "через")} ${leg.via}`
                              : ""}
                          </span>
                        </span>
                        {booking && (
                          <Badge tone="success" size="sm" className={styles.legBookedBadge}>
                            <Ticket size={12} aria-hidden />
                            {t("tripWorkspace.route.booked", "Забронировано")}
                          </Badge>
                        )}
                      </button>
                    );
                  })()}
                  {legs[index] && findRouteBooking(legs[index].bookedBookingId) && (
                    <p className={styles.legBookingDetails}>
                      {findRouteBooking(legs[index].bookedBookingId)?.details}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          ref={mapPanelRef}
          className={styles.mapPanel}
          data-alesya-target="route-map"
          aria-label={t("tripWorkspace.route.map", "Карта маршрута")}
        >
          <TripRouteMap
            stops={stops}
            legs={legs}
            activeStopId={activeStopId}
            onStopSelect={setActiveStopId}
          />

          {!alesyaDismissed && (
            <button type="button" className={styles.alesyaBubble} data-export-ignore onClick={handleFindLunch}>
              <div className={styles.alesyaAvatar}>
                <Sparkles size={14} />
              </div>
              <div className={styles.alesyaContent}>
                <p>
                  {t(
                    "tripWorkspace.route.alesyaHint",
                    "От Мира до Несвижа около 40 минут. Найти места для обеда рядом с замком Мира?"
                  )}
                </p>
                <span className={styles.alesyaAction}>
                  {t("tripWorkspace.route.findLunch", "Найти обед")}
                </span>
              </div>
            </button>
          )}
        </section>
      </div>

      <Modal
        open={!!menuStop}
        onClose={() => setMenuStop(null)}
        title={menuStop?.name}
        size="sm"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setMenuStop(null)}>
              {t("common.cancel", "Отмена")}
            </Button>
          </div>
        }
      >
        {menuStop && (
          <ul className={styles.menuList}>
            <li>
              <button type="button" onClick={() => openEditTime(menuStop)}>
                {t("tripWorkspace.route.editTime", "Изменить время")}
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setActiveStopId(menuStop.id);
                  window.open(mapsUrl(menuStop), "_blank", "noopener,noreferrer");
                  setMenuStop(null);
                }}
              >
                <ExternalLink size={14} />
                {t("tripWorkspace.route.openInMaps", "Открыть в картах")}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => openPhotoPicker(menuStop.id)}>
                <ImagePlus size={14} />
                {t("tripWorkspace.route.addPhoto", "Добавить фото")}
              </button>
            </li>
            <li>
              <button type="button" className={styles.menuDanger} onClick={() => removeStopFromRoute(menuStop)}>
                <Trash2 size={14} />
                {t("tripWorkspace.route.removeStop", "Убрать из маршрута")}
              </button>
            </li>
          </ul>
        )}
      </Modal>

      <Modal
        open={!!editTimeStop}
        onClose={() => setEditTimeStop(null)}
        title={t("tripWorkspace.route.editTime", "Изменить время")}
        subtitle={editTimeStop?.name}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setEditTimeStop(null)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" onClick={saveStopTime}>
              {t("common.save", "Сохранить")}
            </Button>
          </div>
        }
      >
        <Input
          type="time"
          label={t("tripWorkspace.route.stopTime", "Время прибытия")}
          value={draftTime}
          onChange={(e) => setDraftTime(e.target.value)}
        />
      </Modal>

      <Modal
        open={legPickerIndex != null}
        onClose={() => setLegPickerIndex(null)}
        title={t("tripWorkspace.route.selectTransport", "Выбор транспорта")}
        subtitle={
          legPickerIndex != null
            ? `${stops[legPickerIndex]?.name ?? ""} → ${stops[legPickerIndex + 1]?.name ?? ""}`
            : undefined
        }
        footer={
          <Button variant="outline" onClick={openBookingForLeg}>
            {t("tripWorkspace.route.openBooking", "К бронированию")}
          </Button>
        }
      >
        {legPickerIndex != null && legs[legPickerIndex] && (
          <div className={styles.transportPicker}>
            <p className={styles.transportPickerHint}>
              {t("tripWorkspace.route.selectTransportHint", "Выберите способ передвижения или привяжите уже купленный билет.")}
            </p>
            <div className={styles.transportModes}>
              {(LEG_MODE_OPTIONS[legs[legPickerIndex].id] ?? []).map((option) => {
                const Icon = legModeIcon(option.mode);
                const isActive = legs[legPickerIndex].mode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    className={cn(styles.transportModeBtn, isActive && styles.transportModeBtnActive)}
                    onClick={() => applyLegSelection(option.mode)}
                  >
                    <Icon size={16} aria-hidden />
                    <span className={styles.transportModeLabel}>
                      {t(option.labelKey, option.fallback)}
                      <span className={styles.transportModeMeta}>
                        {option.duration} · {option.distance}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {(() => {
              const mode = legs[legPickerIndex].mode;
              const bookings = bookingsForLegMode(mode);
              if (bookings.length === 0) return null;
              return (
                <div className={styles.transportBookings}>
                  <h3>{t("tripWorkspace.route.savedTickets", "Уже забронировано")}</h3>
                  <ul className={styles.transportBookingList}>
                    {bookings.map((booking) => (
                      <li key={booking.id}>
                        <button
                          type="button"
                          className={cn(
                            styles.transportBookingRow,
                            legs[legPickerIndex].bookedBookingId === booking.id && styles.transportBookingRowActive
                          )}
                          onClick={() => applyLegSelection(mode, booking.id)}
                        >
                          <Ticket size={14} aria-hidden />
                          <div>
                            <strong>{booking.title}</strong>
                            <span>{booking.details}</span>
                          </div>
                          <Badge tone="success" size="sm">
                            {booking.amount}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
}
