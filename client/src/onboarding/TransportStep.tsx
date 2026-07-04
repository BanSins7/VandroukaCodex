"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Bus, Car, ExternalLink, Route, Split, Train } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import {
  catalogCleanName,
  catalogDisplayName,
  fetchCatalogLocationsByIds,
} from "@/lib/catalogLocations";
import {
  fetchTransportSegmentSchedule,
  resolveTransportSegmentAction,
  type TransportSegmentAction,
} from "@/lib/onboardingTransportLinks";
import {
  isSameCity,
  resolveBusTransportNode,
  resolveTransportNode,
} from "@/lib/transportNodeResolver";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type {
  DepartureLocation,
  PreferredTransport,
  RouteStop,
  TransportMode,
  TransportScheduleOption,
  TransportSegment,
  TransportState,
  TravelDates,
} from "./onboardingTypes";
import styles from "./TransportStep.module.scss";

interface TransportStepProps {
  transport: TransportState;
  departureLocation: DepartureLocation;
  routeStops: RouteStop[];
  travelDates: TravelDates;
  onTransportChange: (state: TransportState) => void;
}

const TRANSPORT_OPTIONS: {
  key: PreferredTransport;
  labelKey: string;
  icon: typeof Car;
}[] = [
  { key: "car", labelKey: "onboarding.transportCar", icon: Car },
  { key: "train", labelKey: "onboarding.transportTrain", icon: Train },
  { key: "bus", labelKey: "onboarding.transportBus", icon: Bus },
  { key: "mixed", labelKey: "onboarding.transportMixed", icon: Split },
];

function formatDuration(minutes?: number) {
  if (!minutes) return "";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (!hours) return `${mins}m`;
  if (!mins) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function dayDateFromIndex(travelDates: TravelDates, idx: number): string {
  const base = travelDates.departureDate ?? travelDates.startDate;
  if (!base || !/^\d{4}-\d{2}-\d{2}$/.test(base)) return "";
  const start = new Date(`${base}T00:00:00`);
  if (Number.isNaN(start.getTime())) return "";
  const day = new Date(start);
  day.setDate(start.getDate() + idx);
  return day.toISOString().slice(0, 10);
}

interface SegmentSource {
  fromPlaceId: string;
  fromPointRaw: unknown;
  toPlaceId: string;
  toPointRaw: unknown;
}

function makeSegmentSources(
  departureLocation: DepartureLocation,
  routeStops: RouteStop[],
  catalogById: Map<string, CatalogLocation>,
  locale: string,
): SegmentSource[] {
  if (routeStops.length === 0) return [];

  const stops = [
    {
      placeId: "departure",
      label:
        departureLocation.city?.trim() ||
        departureLocation.label?.split(",")[0]?.trim() ||
        "Minsk",
      lng: departureLocation.lng,
      lat: departureLocation.lat,
    },
    ...routeStops.map((stop) => {
      const place = catalogById.get(stop.placeId) ?? null;
      return {
        placeId: stop.placeId,
        label: place ? catalogDisplayName(place, locale) : catalogCleanName(stop.placeId),
        lat: place?.coordinates?.[0],
        lng: place?.coordinates?.[1],
      };
    }),
  ];

  const sources: SegmentSource[] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const from = stops[i];
    const to = stops[i + 1];
    if (!from || !to) continue;
    const fromPlace = catalogById.get(from.placeId) ?? null;
    const toPlace = catalogById.get(to.placeId) ?? null;
    sources.push({
      fromPlaceId: from.placeId,
      fromPointRaw: fromPlace ?? {
        label: from.label,
        coordinates: from.lat != null && from.lng != null ? { lat: from.lat, lng: from.lng } : undefined,
      },
      toPlaceId: to.placeId,
      toPointRaw: toPlace ?? {
        label: to.label,
        coordinates: to.lat != null && to.lng != null ? { lat: to.lat, lng: to.lng } : undefined,
      },
    });
  }
  return sources;
}

function mixedModeForIndex(idx: number): TransportMode {
  return idx % 2 === 0 ? "train" : "taxi";
}

function actionModeForSegment(preferred: PreferredTransport, idx: number): TransportMode {
  if (preferred === "mixed") return mixedModeForIndex(idx);
  return preferred;
}

function buildSegment(
  preferredTransport: PreferredTransport,
  source: SegmentSource,
  travelDatesWithDay: TravelDates,
  locale: string,
  idx: number,
): TransportSegment {
  const mode = actionModeForSegment(preferredTransport, idx);
  const action = resolveTransportSegmentAction(
    mode,
    source.fromPointRaw,
    source.toPointRaw,
    travelDatesWithDay,
    locale,
  );

  return {
    fromPlaceId: source.fromPlaceId,
    toPlaceId: source.toPlaceId,
    fromLabel: action.fromLabel,
    toLabel: action.toLabel,
    fromCity: action.fromCity,
    toCity: action.toCity,
    fromTitle: action.fromTitle,
    toTitle: action.toTitle,
    displayTitle: action.displayTitle,
    displaySubtitleKey: action.displaySubtitleKey,
    isSameCity: action.isSameCity,
    mode,
    durationMinutes: idx === 0 ? 80 : 55,
    priceByn: idx === 0 ? 12 : 9,
    provider: providerForMode(mode, idx),
    actionType: action.actionType,
    actionUrl: action.actionUrl ?? "",
    secondaryActionUrl: action.secondaryActionUrl ?? undefined,
    secondaryActionLabelKey: action.secondaryActionLabelKey,
    actionProvider: action.actionProvider,
    isValidLink: action.isValidLink,
    actionReasonKey: action.actionReasonKey,
    actionReasonFallback: action.actionReasonFallback,
    dateRequired: action.dateRequired,
    navWarningKey: action.navWarningKey,
    navPointType: action.navPointType,
    fromBusHubTitle: action.fromBusHubTitle,
    toBusHubTitle: action.toBusHubTitle,
    busHubMapping: action.busHubMapping,
    fromStationCode: action.fromStationCode,
    toStationCode: action.toStationCode,
  };
}

function providerForMode(mode: TransportMode, idx: number): string {
  if (mode === "train") return "Belarusian Railway";
  if (mode === "bus") return idx === 0 ? "Intercity bus" : "Minibus";
  if (mode === "taxi") return "Kiwitaxi";
  if (mode === "car") return "Google Maps";
  return "Mixed transport";
}

function scheduleFetchKey(segment: TransportSegment, dayDate: string): string {
  return `${segment.fromPlaceId}|${segment.toPlaceId}|${segment.mode}|${segment.actionType}|${dayDate}`;
}

type ScheduleState = {
  options: TransportScheduleOption[];
  unavailable: boolean;
};

export function TransportStep({
  transport,
  departureLocation,
  routeStops,
  travelDates,
  onTransportChange,
}: TransportStepProps) {
  const { t, i18n } = useTranslation();
  const [catalogById, setCatalogById] = useState<Map<string, CatalogLocation>>(
    () => new Map(),
  );
  const [pendingSegment, setPendingSegment] = useState<TransportSegment | null>(null);
  const [scheduleByKey, setScheduleByKey] = useState<Record<string, ScheduleState>>({});
  const [showSameCityDetail, setShowSameCityDetail] = useState(false);
  const fetchedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const ids = routeStops.map((stop) => stop.placeId).filter(Boolean);
    if (ids.length === 0) return;

    let cancelled = false;
    void fetchCatalogLocationsByIds(ids).then((places) => {
      if (cancelled) return;
      setCatalogById((current) => {
        const next = new Map(current);
        for (const place of places) next.set(place.id, place);
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [routeStops]);

  const sources = useMemo(
    () => makeSegmentSources(departureLocation, routeStops, catalogById, i18n.language),
    [catalogById, departureLocation, routeStops, i18n.language],
  );

  const segmentDateBase = travelDates.departureDate ?? travelDates.startDate ?? null;

  const segments = useMemo<TransportSegment[]>(() => {
    if (sources.length === 0) return [];
    return sources.map((source, idx) => {
      const dayDate = dayDateFromIndex(travelDates, idx) || segmentDateBase || "";
      const travelDatesWithDay: TravelDates = {
        ...travelDates,
        departureDate: dayDate || travelDates.departureDate,
      };
      return buildSegment(transport.preferredTransport, source, travelDatesWithDay, i18n.language, idx);
    });
  }, [sources, transport.preferredTransport, travelDates, segmentDateBase, i18n.language]);

  // Push segments to parent (controlled component).
  const lastEmittedRef = useRef<string>("");
  useEffect(() => {
    const signature = JSON.stringify(segments);
    if (signature === lastEmittedRef.current) return;
    lastEmittedRef.current = signature;
    onTransportChange({ preferredTransport: transport.preferredTransport, segments });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segments]);

  const totals = useMemo(() => {
    return segments.reduce(
      (acc, segment) => ({
        duration: acc.duration + (segment.durationMinutes ?? 0),
        price: acc.price + (segment.priceByn ?? 0),
      }),
      { duration: 0, price: 0 },
    );
  }, [segments]);

  const selectTransport = (preferredTransport: PreferredTransport) => {
    fetchedKeysRef.current = new Set();
    setScheduleByKey({});
    onTransportChange({ preferredTransport, segments: [] });
  };

  // Async live-schedule fetch for "schedule" / "schedule-help" segments.
  useEffect(() => {
    let cancelled = false;
    const dateCache =
      segmentDateBase && /^\d{4}-\d{2}-\d{2}$/.test(segmentDateBase) ? segmentDateBase : "";
    if (!dateCache) return;

    const runnable = segments.filter((segment, index) => {
      const dayDate = dayDateFromIndex(travelDates, index) || dateCache;
      const key = scheduleFetchKey(segment, dayDate);
      if (fetchedKeysRef.current.has(key)) return false;
      return (
        segment.actionType === "schedule" ||
        segment.actionType === "train-schedule" ||
        segment.actionType === "bus-schedule" ||
        segment.actionType === "schedule-help"
      );
    });

    if (runnable.length === 0) return;

    void Promise.all(
      runnable.map(async (segment, index) => {
        const dayDate = dayDateFromIndex(travelDates, index) || dateCache;
        const key = scheduleFetchKey(segment, dayDate);
        fetchedKeysRef.current.add(key);

        // Bus mode uses the dedicated bus resolver so the curated bus hub table
        // resolves natural POIs ("Dzerzhinskaya Hill" → "Dzerzhinsk") before
        // the Yandex schedule fetch. Other modes use the generic resolver.
        const useBusResolver = segment.mode === "bus";
        const fromNode = useBusResolver
          ? resolveBusTransportNode(segment.fromLabel)
          : resolveTransportNode(segment.fromLabel);
        const toNode = useBusResolver
          ? resolveBusTransportNode(segment.toLabel)
          : resolveTransportNode(segment.toLabel);
        if (isSameCity(fromNode as never, toNode as never)) {
          return { key, options: [], unavailable: true };
        }

        const action: TransportSegmentAction = {
          fromLabel: segment.fromLabel,
          toLabel: segment.toLabel,
          fromCity: fromNode.city ?? segment.fromLabel,
          toCity: toNode.city ?? segment.toLabel,
          fromTitle: segment.fromTitle ?? segment.fromLabel,
          toTitle: segment.toTitle ?? segment.toLabel,
          displayTitle: segment.displayTitle ?? `${segment.fromLabel} → ${segment.toLabel}`,
          displaySubtitleKey: segment.displaySubtitleKey ?? "onboarding.transportActionHelp",
          isSameCity: false,
          actionType: segment.actionType,
          actionUrl: segment.actionUrl,
          isValidLink: !!segment.actionUrl,
          isValidPrimaryAction: segment.actionProvider === "yandex-rasp",
          actionProvider: segment.actionProvider,
          // Forward curated Yandex station codes through to the API caller:
          // bus mode carries them on the segment, populated by the bus resolver.
          fromStationCode: useBusResolver
            ? (fromNode as { yandexCode?: string }).yandexCode ?? null
            : null,
          toStationCode: useBusResolver
            ? (toNode as { yandexCode?: string }).yandexCode ?? null
            : null,
        };

        const result = await fetchTransportSegmentSchedule(action, {
          date: dayDate,
          mode: segment.mode === "bus" ? "bus" : "train",
          lang: localeToYandex(i18n.language),
        });
        return { key, options: result.options, unavailable: result.unavailable };
      }),
    ).then((results) => {
      if (cancelled) return;
      setScheduleByKey((prev) => {
        const next = { ...prev };
        for (const result of results) {
          if (!result) continue;
          next[result.key] = { options: result.options, unavailable: result.unavailable };
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segments, segmentDateBase, i18n.language]);

  // Merge live-schedule state into segments for rendering + emit.
  const mergedSegments = useMemo<TransportSegment[]>(() => {
    return segments.map((segment, idx) => {
      const dayDate = dayDateFromIndex(travelDates, idx) || segmentDateBase || "";
      const key = scheduleFetchKey(segment, dayDate);
      const state = scheduleByKey[key];
      if (!state) return segment;
      return {
        ...segment,
        scheduleOptions: state.options.length ? state.options : undefined,
        scheduleUnavailable: state.unavailable ? true : undefined,
        actionType: state.unavailable ? "schedule-unavailable" : segment.actionType,
        actionProvider: state.unavailable ? "none" : segment.actionProvider,
        actionUrl: state.unavailable ? "" : segment.actionUrl,
        actionReasonKey: state.unavailable
          ? (segment.mode === "bus"
            ? "onboarding.transportNoBusScheduleFound"
            : "onboarding.transportNoTrainScheduleFound")
          : segment.actionReasonKey,
      };
    });
  }, [segments, scheduleByKey, travelDates, segmentDateBase]);

  useEffect(() => {
    const signature = JSON.stringify(mergedSegments);
    if (signature === lastEmittedRef.current) return;
    lastEmittedRef.current = signature;
    onTransportChange({ preferredTransport: transport.preferredTransport, segments: mergedSegments });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedSegments]);

  // Detect a long run of same-city segments (more than 3) to collapse into a
  // single "Local route in {city}" summary card. The rest stay individually openable.
  const sameCityCollapse = useMemo(() => {
    if (mergedSegments.length <= 3) return null;
    // Longest consecutive run of isSameCity === true.
    let bestStart = -1;
    let bestLen = 0;
    let runStart = -1;
    let runLen = 0;
    mergedSegments.forEach((seg, idx) => {
      if (seg.isSameCity) {
        if (runStart === -1) runStart = idx;
        runLen += 1;
      } else {
        if (runLen > bestLen) { bestLen = runLen; bestStart = runStart; }
        runStart = -1;
        runLen = 0;
      }
    });
    if (runLen > bestLen) { bestLen = runLen; bestStart = runStart; }
    if (bestLen <= 3) return null;
    const city = mergedSegments[bestStart]?.fromCity ?? "";
    return {
      start: bestStart,
      length: bestLen,
      city,
      stops: bestLen + 1,
    };
  }, [mergedSegments]);

  const openPendingSegment = () => {
    if (!pendingSegment?.actionUrl) return;
    window.open(pendingSegment.actionUrl, "_blank", "noopener,noreferrer");
    setPendingSegment(null);
  };

  const openSecondaryAction = () => {
    if (!pendingSegment?.secondaryActionUrl) return;
    window.open(pendingSegment.secondaryActionUrl, "_blank", "noopener,noreferrer");
    setPendingSegment(null);
  };

  const dateRangeLabel = useMemo(() => {
    const startDate = travelDates.departureDate ?? travelDates.startDate;
    const endDate = travelDates.returnDate ?? travelDates.endDate;
    if (!startDate || !endDate) return "";
    return `${t("onboarding.departureDate")}: ${startDate} · ${t("onboarding.endDate")}: ${endDate}`;
  }, [t, travelDates.departureDate, travelDates.endDate, travelDates.returnDate, travelDates.startDate]);

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <h1 className={styles.title}>{t("onboarding.transportTitle")}</h1>
        {dateRangeLabel && <p className={styles.dateRange}>{dateRangeLabel}</p>}
      </div>

      <div className={styles.transportGrid}>
        {TRANSPORT_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = transport.preferredTransport === option.key;
          return (
            <button
              key={option.key}
              type="button"
              className={`${styles.transportCard} ${active ? styles.transportCardActive : ""}`}
              onClick={() => selectTransport(option.key)}
              aria-pressed={active}
            >
              <Icon size={28} aria-hidden />
              <span>{t(option.labelKey)}</span>
            </button>
          );
        })}
      </div>

      <section className={styles.recommendations}>
        <h2 className={styles.sectionTitle}>
          {t("onboarding.transportRecommended")}
        </h2>

        {mergedSegments.length > 0 ? (
          <div className={styles.segmentList}>
            {mergedSegments.map((segment, index) => {
              const collapsed =
                sameCityCollapse != null &&
                !showSameCityDetail &&
                index >= sameCityCollapse.start &&
                index < sameCityCollapse.start + sameCityCollapse.length;

              if (collapsed && index === sameCityCollapse!.start) {
                return (
                  <article
                    key={`samecity-summary-${index}`}
                    className={`${styles.segmentCard} ${styles.segmentSummary}`}
                  >
                    <div className={styles.segmentMain}>
                      <strong>
                        {t("onboarding.transportLocalRouteInCity", "", { city: sameCityCollapse!.city || "" })}
                      </strong>
                      <small>
                        {t("onboarding.transportSameCityStopsCount", "{{count}} stops", {
                          count: sameCityCollapse!.stops,
                        })}
                      </small>
                    </div>
                    <button
                      type="button"
                      className={styles.segmentAction}
                      onClick={() => setShowSameCityDetail(true)}
                    >
                      {t("onboarding.showAllSegments", "Show all segments")}
                    </button>
                  </article>
                );
              }
              if (collapsed) return null; // hidden until expanded

              const title = segment.displayTitle ||
                `${segment.fromLabel} → ${segment.toLabel}`;
              const subtitle = subtitleForSegment(segment, t);
              const actionLabel = transportActionLabel(segment.actionType, segment.mode, t);
              const hasModalContent = !!segment.actionUrl ||
                !!segment.scheduleOptions?.length ||
                !!segment.secondaryActionUrl ||
                segment.actionType === "schedule-help" ||
                segment.actionType === "station-selection-needed" ||
                segment.actionType === "help" ||
                segment.actionType === "unavailable";
              const actionDisabled = !hasModalContent;

              return (
                <article key={`${segment.fromPlaceId}-${segment.toPlaceId}-${index}`} className={styles.segmentCard}>
                  <div className={styles.segmentMain}>
                    <strong>{title}</strong>
                    <small>{subtitle}</small>
                    {segment.navWarningKey && (
                      <small className={styles.segmentNavWarning}>
                        {t(segment.navWarningKey, "Navigation point may be approximate")}
                      </small>
                    )}
                    {sameCityCollapse && index === sameCityCollapse.start + sameCityCollapse.length - 1 && (
                      <button
                        type="button"
                        className={styles.segmentLink}
                        onClick={() => setShowSameCityDetail(false)}
                      >
                        {t("onboarding.hideSegments", "Hide segments")}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className={styles.segmentAction}
                    disabled={actionDisabled}
                    aria-label={`${actionLabel}: ${title}`}
                    onClick={() => setPendingSegment(segment)}
                  >
                    <ExternalLink size={14} aria-hidden />
                    {actionLabel}
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.emptySegments}>
            <Route size={26} aria-hidden />
            <strong>{t("onboarding.transportNotAvailable", "Not available yet")}</strong>
            <span>{t("onboarding.transportNeedsRoute", "Добавьте хотя бы одну точку маршрута, чтобы увидеть транспорт.")}</span>
          </div>
        )}
      </section>

      <section className={styles.totalsCard}>
        <div>
          <span className={styles.totalsLabel}>
            {t("onboarding.transportEstimatedTotals")}
          </span>
          <div className={styles.totalsValues}>
            <strong>{formatDuration(totals.duration)}</strong>
            <strong>
              ~{totals.price} {t("onboarding.transportByn")}
            </strong>
          </div>
        </div>
        <Route size={28} aria-hidden />
      </section>

      <Modal
        open={pendingSegment !== null}
        onClose={() => setPendingSegment(null)}
        title={pendingSegment ? (pendingSegment.displayTitle || `${pendingSegment.fromLabel} → ${pendingSegment.toLabel}`) : undefined}
        subtitle={pendingSegment ? subtitleForSegment(pendingSegment, t) : undefined}
        size="sm"
        footer={
          pendingSegment ? (
            <div className={styles.modalFooter}>
              <Button size="sm" variant="ghost" onClick={() => setPendingSegment(null)}>
                {t("common.cancel", "Отмена")}
              </Button>
              {pendingSegment.actionUrl ? (
                <Button size="sm" variant="primary" leftIcon={<ExternalLink size={14} />} onClick={openPendingSegment}>
                  {transportActionLabel(pendingSegment.actionType, pendingSegment.mode, t)}
                </Button>
              ) : pendingSegment.actionType === "station-selection-needed" ? (
                // Manual station picker not fully built — primary modal action
                // is a non-link "Choose station manually" placeholder so the
                // user-visible card text matches the spec while the UI is
                // structured for the future station-search flow.
                <Button size="sm" variant="primary" onClick={() => setPendingSegment(null)}>
                  {t("onboarding.transportActionManualStation", "Choose station manually")}
                </Button>
              ) : null}
              {pendingSegment.secondaryActionUrl && !pendingSegment.actionUrl ? (
                <Button size="sm" variant="secondary" leftIcon={<ExternalLink size={14} />} onClick={openSecondaryAction}>
                  {t(
                    pendingSegment.secondaryActionLabelKey ?? "onboarding.transportActionOpenMapRoute",
                    "Open map route",
                  )}
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => setPendingSegment(null)}>
                {t("common.close", "Закрыть")}
              </Button>
            </div>
          ) : undefined
        }
      >
        {pendingSegment && (
          <div className={styles.confirmBody}>
            {pendingSegment.actionType === "local-route" || pendingSegment.actionType === "map" ? (
              <p>
                {t(
                  "onboarding.transportSameCityHint",
                  "Both points are in the same city — no train needed. Use city transport, taxi, or walking.",
                )}
              </p>
            ) : pendingSegment.actionType === "station-selection-needed" ? (
              <>
                <p>
                  {pendingSegment.mode === "train"
                    ? t("onboarding.transportNoTrainScheduleFound", "No train schedule was found between the nearest reliable stations.")
                    : t("onboarding.transportNoBusScheduleFound", "No bus schedule was found between the nearest reliable hubs.")}
                </p>
                {pendingSegment.actionReasonKey && (
                  <p className={styles.segmentReason}>
                    {t(pendingSegment.actionReasonKey, pendingSegment.actionReasonFallback)}
                  </p>
                )}
                {pendingSegment.secondaryActionUrl && (
                  <p className={styles.segmentSecondaryAction}>
                    <button
                      type="button"
                      className={styles.segmentSecondaryLink}
                      onClick={openSecondaryAction}
                    >
                      <ExternalLink size={12} aria-hidden />
                      {t(
                        pendingSegment.secondaryActionLabelKey ?? "onboarding.transportActionOpenMapRoute",
                        "Open map route",
                      )}
                    </button>
                    <small>
                      {t("onboarding.transportMapFallbackHint", "This map route is only a fallback")}
                    </small>
                  </p>
                )}
              </>
            ) : pendingSegment.scheduleUnavailable || pendingSegment.actionType === "schedule-unavailable" || pendingSegment.actionType === "schedule-help" ? (
              <>
                <p>
                  {t(
                    "onboarding.transportScheduleUnavailable",
                    "Schedule unavailable",
                  )}
                </p>
                {pendingSegment.actionReasonKey && (
                  <p className={styles.segmentReason}>
                    {t(pendingSegment.actionReasonKey, pendingSegment.actionReasonFallback)}
                  </p>
                )}
                {pendingSegment.secondaryActionUrl && (
                  <p className={styles.segmentSecondaryAction}>
                    <button
                      type="button"
                      className={styles.segmentSecondaryLink}
                      onClick={openSecondaryAction}
                    >
                      <ExternalLink size={12} aria-hidden />
                      {t("onboarding.transportActionOpenMapRoute", "Open map route")}
                    </button>
                    <small>
                      {t("onboarding.transportMapFallbackHint", "This map route is only a fallback")}
                    </small>
                  </p>
                )}
              </>
            ) : pendingSegment.dateRequired ? (
              <p>
                {t(
                  "onboarding.transportReasonSelectDate",
                  "Select trip date first",
                )}
              </p>
            ) : pendingSegment.actionType === "help" ? (
              <>
                <p>
                  {t(
                    "onboarding.transportActionHelp",
                    "Available with our help",
                  )}
                </p>
                {pendingSegment.actionReasonKey && (
                  <p className={styles.segmentReason}>
                    {t(pendingSegment.actionReasonKey, pendingSegment.actionReasonFallback)}
                  </p>
                )}
                {pendingSegment.secondaryActionUrl && (
                  <p className={styles.segmentSecondaryAction}>
                    <button
                      type="button"
                      className={styles.segmentSecondaryLink}
                      onClick={openSecondaryAction}
                    >
                      <ExternalLink size={12} aria-hidden />
                      {t("onboarding.transportActionOpenMapRoute", "Open map route")}
                    </button>
                  </p>
                )}
              </>              ) : pendingSegment.actionType === "kiwitaxi" ? (
              <p>
                {t(
                  "onboarding.transportKiwitaxiHint",
                  "Opens the Kiwitaxi transfer page. Enter pickup and drop-off there to see real transfer offers.",
                )}
              </p>
            ) : (
              <p>
                {t(
                  "onboarding.transportExternalConfirm",
                  "Откроем страницу провайдера. Проверка расписания и оформление билетов происходят там.",
                )}
              </p>
            )}

            {pendingSegment.actionReasonKey &&
              !["schedule-help", "help", "unavailable"].includes(pendingSegment.actionType) &&
              (pendingSegment.actionType === "kiwitaxi" ||
                pendingSegment.actionType === "map") && (
              <p className={styles.segmentReason}>
                {t(pendingSegment.actionReasonKey, pendingSegment.actionReasonFallback)}
              </p>
            )}

            {pendingSegment.scheduleOptions && pendingSegment.scheduleOptions.length > 0 && (
              <ul className={styles.scheduleList}>
                {pendingSegment.scheduleOptions.slice(0, 3).map((option) => (
                  <li key={option.id}>
                    <strong>{option.title}</strong>
                    <span>
                      {option.departureTime?.slice(11, 16) ?? "--:--"} →{" "}
                      {option.arrivalTime?.slice(11, 16) ?? "--:--"}
                    </span>
                    {option.price && (
                      <span>{option.price.amount} {option.price.currency}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {pendingSegment.actionUrl && (
              <span>{pendingSegment.actionUrl.replace(/^https:\/\//, "")}</span>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function localeToYandex(locale: string): string {
  if (locale.startsWith("en")) return "en_US";
  if (locale.startsWith("be")) return "be_BY";
  if (locale.startsWith("uk")) return "uk_UA";
  return "ru_RU";
}

// ── Action label / subtitle helpers ────────────────────────────────────────────

function transportActionLabel(
  actionType: TransportSegment["actionType"],
  mode: TransportSegment["mode"],
  t: TFunction,
): string {
  if (actionType === "book") return t("onboarding.transportActionBook", "Book");
  if (actionType === "kiwitaxi") return t("onboarding.transportActionOpenKiwitaxi", "Open Kiwitaxi");
  if (actionType === "map" || actionType === "local-route") {
    return mode === "car"
      ? t("onboarding.transportActionOpenCarRoute", "Open car route")
      : t("onboarding.transportActionLocalRoute", "Open map route");
  }
  if (["schedule", "train-schedule", "bus-schedule"].includes(actionType)) return t("onboarding.transportActionSchedule", "View schedule");
  if (actionType === "schedule-unavailable") return t("onboarding.transportScheduleUnavailable", "Schedule unavailable");
  if (actionType === "schedule-help") return t("onboarding.transportNoScheduleFound", "No schedule found");
  if (actionType === "station-selection-needed") return t("onboarding.transportActionManualStation", "Choose station manually");
  if (actionType === "open-app") {
    return mode === "car"
      ? t("onboarding.transportActionOpenCarRoute", "Open car route")
      : t("onboarding.transportActionLocalRoute", "Open map route");
  }
  if (actionType === "help") return t("onboarding.transportActionHelp", "Available with our help");
  if (actionType === "unavailable") return t("onboarding.transportReasonSelectDate", "Select trip date first");
  return t("onboarding.transportActionUnavailable", "Not available yet");
}

/**
 * Render the short subtitle line for a segment, using its `displaySubtitleKey`
 * and feeding it the resolver city / fromCity / toCity as i18n interpolation
 * params. This is the only place titles become a single short line — never a
 * card main title.
 */
function subtitleForSegment(
  segment: TransportSegment,
  t: TFunction,
): string {
  const key = segment.displaySubtitleKey;
  if (!key) {
    // Fallback for older segments without the resolver-set key.
    return bookingStatusLabel(segment.actionType, t);
  }
  const city = segment.fromCity || segment.toCity || "";
  if (key === "onboarding.transportLocalRouteCity" && city) {
    return t("onboarding.transportLocalRouteCity", "Local route · {{city}}", { city });
  }
  if (key === "onboarding.transportRouteByCarCities" && segment.fromCity && segment.toCity) {
    return t("onboarding.transportRouteByCarCities", "Route by car · {{fromCity}} → {{toCity}}", {
      fromCity: segment.fromCity,
      toCity: segment.toCity,
    });
  }
  if (key === "onboarding.transportTrainScheduleCities" && segment.fromCity && segment.toCity) {
    return t("onboarding.transportTrainScheduleCities", "Train schedule · {{fromCity}} → {{toCity}}", {
      fromCity: segment.fromCity,
      toCity: segment.toCity,
    });
  }
  if (key === "onboarding.transportBusScheduleCities" && segment.fromCity && segment.toCity) {
    return t("onboarding.transportBusScheduleCities", "Bus schedule · {{fromCity}} → {{toCity}}", {
      fromCity: segment.fromCity,
      toCity: segment.toCity,
    });
  }
  // Bus mode with one or both endpoints resolved to a nearest practical bus
  // hub (the card title still shows the real POI names; subtitle indicates
  // the action refers to the nearest hub corridor).
  if (key === "onboarding.transportBusScheduleNearestHub" && segment.fromBusHubTitle && segment.toBusHubTitle) {
    return t(
      "onboarding.transportBusScheduleNearestHub",
      "Bus schedule · nearest hub {{fromHub}} → {{toHub}}",
      {
        fromHub: segment.fromBusHubTitle,
        toHub: segment.toBusHubTitle,
      },
    );
  }
  // Train mode with natural-POI endpoint — no station resolved yet. The card
  // shows "Schedule unavailable" since the user must pick stations manually.
  if (key === "onboarding.transportTrainScheduleNearestStation") {
    return t(
      "onboarding.transportTrainScheduleNearestStation",
      "Schedule unavailable · no reliable railway station",
    );
  }
  return t(key);
}

function bookingStatusLabel(actionType: TransportSegment["actionType"], t: TFunction) {
  if (actionType === "book") return t("onboarding.transportBookingAvailable", "Booking available");
  if (actionType === "kiwitaxi") return t("onboarding.transportTransferProvider", "Transfer provider");
  if (actionType === "map") return t("onboarding.transportSameCityRoute", "Same city route");
  if (["schedule", "train-schedule", "bus-schedule"].includes(actionType)) return t("onboarding.transportScheduleAvailable", "Schedule available");
  if (actionType === "schedule-unavailable") return t("onboarding.transportScheduleUnavailable", "Schedule unavailable");
  if (actionType === "schedule-help") return t("onboarding.transportScheduleUnavailable", "Schedule unavailable");
  if (actionType === "station-selection-needed") return t("onboarding.transportScheduleUnavailable", "Schedule unavailable");
  if (actionType === "local-route") return t("onboarding.transportLocalRoute", "Local route");
  if (actionType === "open-app") return t("onboarding.transportOpenExternal", "Use provider app");
  if (actionType === "help") return t("onboarding.transportHelpAvailable", "We can help arrange it");
  return t("onboarding.transportNotAvailable", "Not available yet");
}
