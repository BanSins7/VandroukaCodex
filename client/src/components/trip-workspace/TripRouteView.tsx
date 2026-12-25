"use client";

import dynamic from "next/dynamic";
import { Download, FileSpreadsheet, List, Map as MapIcon, MapPin, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import { Avatar, AvatarGroup, Badge, Button, Loader } from "@/components/ui";
import { TripRouteSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { buildExternalMapPlaceUrl, buildExternalMapRouteUrl, type ExternalMapProvider } from "@/lib/externalMapLinks";
import { ORIGIN_STOP_ID } from "@/lib/routeLegRouting";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { RouteStop } from "@/types/tripRoute";
import { ExternalMapsMenu } from "./route/ExternalMapsMenu";
import { LegTransportDialog, StopDetailsDialog, StopMenuDialog, StopTimeDialog } from "./route/RouteDialogs";
import { RouteLegBlock } from "./route/RouteLegBlock";
import { RouteOriginCard, RouteStopCard } from "./route/RouteStopCard";
import { SortableTimelineItem } from "./route/SortableTimelineItem";
import { useRouteEditing } from "./route/useRouteEditing";
import { useRouteExport } from "./route/useRouteExport";
import { useRouteSuggestions } from "./route/useRouteSuggestions";
import { useTripRouteData } from "./route/useTripRouteData";
import styles from "./TripRouteView.module.scss";

const TripRouteMap = dynamic(
  () => import("./TripRouteMap").then((m) => ({ default: m.TripRouteMap })),
  { ssr: false, loading: () => <Loader className={styles.mapLoading} /> }
);

interface TripRouteViewProps {
  tripId: string;
}

export function TripRouteView({ tripId }: TripRouteViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const focusStopId = searchParams.get("focusStop")?.trim() || null;
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const route = useTripRouteData(tripId);
  const {
    trip, user, stops, displayLegs, stopTimes, activeStopId, setActiveStopId,
    originStop, firstRealStop, originLegSegments, participantPlans,
  } = route;
  const [mapsMenuStopId, setMapsMenuStopId] = useState<string | null>(null);
  const [routeMapsMenuOpen, setRouteMapsMenuOpen] = useState(false);
  const [failedStopImageIds, setFailedStopImageIds] = useState<Set<string>>(() => new Set());
  const [mobileView, setMobileView] = useState<"map" | "list">("list");
  const [menuStop, setMenuStop] = useState<RouteStop | null>(null);
  const [detailStop, setDetailStop] = useState<RouteStop | null>(null);
  const routeSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!focusStopId || stops.length === 0) return;
    const focusedStop = stops.find((stop) => stop.id === focusStopId && stop.type !== "free-day");
    if (!focusedStop) return;

    setActiveStopId(focusedStop.id);
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(`route-stop-${encodeURIComponent(focusedStop.id)}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusStopId, setActiveStopId, stops]);

  const mapPanelRef = useRef<HTMLElement>(null);

  const href = useCallback(
    (section: string, query?: string) =>
      withLocale(`/dashboard/trip/${tripId}/${section}${query ? `?${query}` : ""}`, locale),
    [locale, tripId]
  );

  const participants = useMemo(
    () => [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you"), avatar: user?.avatar },
      ...(trip?.members ?? []).filter((m) => m.id !== user?.id),
    ],
    [trip?.members, user?.avatar, user?.id, user?.name, t]
  );

  const routeMapStops = useMemo(
    () => (originStop ? [originStop, ...stops] : stops).filter((stop) => stop.type !== "free-day"),
    [originStop, stops]
  );
  const exporter = useRouteExport(route, mapPanelRef);
  const nearby = useRouteSuggestions(route, routeMapStops);
  const { setActiveSuggestionId } = nearby;
  const editing = useRouteEditing(route);

  const handleAddStop = () => {
    router.push(href("locations"));
  };

  const handleOpenGroup = () => {
    router.push(href("group"));
  };

  const openStopInExternalMap = useCallback((stop: RouteStop, provider: ExternalMapProvider) => {
    const url = buildExternalMapPlaceUrl(provider, stop.coordinates);
    window.open(url, "_blank", "noopener,noreferrer");
    setMapsMenuStopId(null);
  }, []);

  const handleMapStopSelect = useCallback((stopId: string) => {
    setActiveStopId(stopId || null);
    if (stopId) setActiveSuggestionId(null);
  }, [setActiveStopId, setActiveSuggestionId]);

  const handleMapSuggestionSelect = useCallback((suggestionId: string) => {
    setActiveSuggestionId(suggestionId || null);
    if (suggestionId) setActiveStopId(null);
  }, [setActiveStopId, setActiveSuggestionId]);

  const handleMapStopDetails = useCallback((stopId: string) => {
    const stop = routeMapStops.find((item) => item.id === stopId || item.placeId === stopId);
    if (stop) setDetailStop(stop);
  }, [routeMapStops]);

  const markImageFailed = (stopId: string) =>
    setFailedStopImageIds((prev) => (prev.has(stopId) ? prev : new Set(prev).add(stopId)));

  const { reorderStops } = editing;
  const handleRouteDragEnd = useCallback(({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    void reorderStops(String(active.id), String(over.id));
  }, [reorderStops]);

  const handleMapStopReorder = useCallback((activeId: string, overId: string) => {
    void reorderStops(activeId, overId);
  }, [reorderStops]);

  const openRouteInExternalMap = useCallback(
    (provider: ExternalMapProvider) => {
      const url = buildExternalMapRouteUrl(provider, routeMapStops);
      if (!url) {
        showToast.error(
          t("tripWorkspace.route.openRouteError")
        );
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
      setRouteMapsMenuOpen(false);
    },
    [routeMapStops, t]
  );

  const handleTagClick = (tagId: string, stop: RouteStop) => {
    const actionUrl = stop.actionUrl ?? stop.action_url;
    const openActionUrl = () => {
      if (!actionUrl) return false;
      window.open(actionUrl, "_blank", "noopener,noreferrer");
      return true;
    };

    switch (tagId) {
      case "tickets":
        if (!openActionUrl()) router.push(href("locations"));
        break;
      case "accommodation":
      case "requires-user-choice":
        if (openActionUrl()) break;
        router.push(href("locations"));
        break;
      case "lunch":
        if (openActionUrl()) break;
        router.push(href("locations", "category=food"));
        break;
      case "dinner":
        if (openActionUrl()) break;
        router.push(href("locations", "category=food"));
        break;
      case "walk":
        setActiveStopId(stop.id);
        showToast.info(t("tripWorkspace.route.walkHint"));
        break;
      default:
        break;
    }
  };

  if (route.isFirstLoad) return <TripRouteSkeleton />;

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerMain}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{t("tripWorkspace.route.title")}</h1>
            <Badge tone="brand" size="sm">
              {t("tripWorkspace.route.stopsCount", { count: stops.length })}
            </Badge>
          </div>
          <p className={styles.subtitle}>
            {trip?.name ?? t("tripWorkspace.currentTrip")}
            {" · "}
            {t("tripWorkspace.route.sharedWithGroup")}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.participantsBtn} onClick={handleOpenGroup} aria-label={t("tripWorkspace.route.openGroup")}>
            <AvatarGroup max={4}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="sm" />
              ))}
            </AvatarGroup>
          </button>
          {stops.length > 0 && routeMapStops.length >= 2 && (
            <ExternalMapsMenu
              isOpen={routeMapsMenuOpen}
              onToggle={() => {
                setRouteMapsMenuOpen((open) => !open);
                setMapsMenuStopId(null);
              }}
              onClose={() => setRouteMapsMenuOpen(false)}
              onSelect={openRouteInExternalMap}
              t={t}
              className={styles.headerMapsMenu}
              triggerClassName={styles.headerMapsTrigger}
              icon="map"
              label={t("tripWorkspace.route.openRouteInMaps")}
              ariaLabel={t(
                "tripWorkspace.route.openRouteInMapsAria"
              )}
            />
          )}
          {stops.length > 0 && (
            <>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Download size={15} />}
                disabled={exporter.exportingPdf}
                onClick={() => void exporter.exportPdf()}
              >
                {exporter.exportingPdf ? t("common.loading") : t("tripWorkspace.route.exportPdf")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<FileSpreadsheet size={15} />}
                disabled={exporter.exportingExcel}
                onClick={() => void exporter.exportExcel()}
              >
                {exporter.exportingExcel ? t("common.loading") : t("tripWorkspace.settings.exportExcelAction")}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus size={15} />}
            data-alesya-target="route-add-stop"
            onClick={handleAddStop}
          >
            {t("tripWorkspace.route.addStop")}
          </Button>
        </div>
      </header>

      {isMobile && (
        <div className={styles.viewSwitch} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "list"}
            className={cn(styles.viewSwitchBtn, mobileView === "list" && styles.viewSwitchBtnActive)}
            onClick={() => setMobileView("list")}
          >
            <List size={16} />
            <span>{t("tripWorkspace.route.viewList")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "map"}
            className={cn(styles.viewSwitchBtn, mobileView === "map" && styles.viewSwitchBtnActive)}
            onClick={() => setMobileView("map")}
          >
            <MapIcon size={16} />
            <span>{t("tripWorkspace.route.viewMap")}</span>
          </button>
        </div>
      )}

      <div className={styles.body}>
        <section
          className={cn(styles.timeline, isMobile && mobileView === "map" && styles.hiddenMobile)}
          data-alesya-target="route-timeline"
          aria-label={t("tripWorkspace.route.timeline")}
        >
          <div className={styles.timelineInner}>
            {originStop && (
              <div key={originStop.id} className={styles.timelineItem}>
                <div className={styles.timelineRail} aria-hidden>
                  <span className={cn(styles.timelineDot, styles.timelineDotOrigin)} />
                  {(stops.length > 0 || originLegSegments.length > 0) && (
                    <span className={styles.timelineLine} />
                  )}
                </div>
                <div className={styles.timelineContent}>
                  <RouteOriginCard stop={originStop} />
                  {originLegSegments.map((segment, segmentIndex) => (
                    <div key={`origin-leg-${segmentIndex}`}>
                      <RouteLegBlock leg={segment} />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {stops.length === 0 && (
              <div className={styles.emptyRouteState}>
                <div className={styles.emptyRouteIcon} aria-hidden><MapPin size={22} /></div>
                <div className={styles.emptyRouteCopy}>
                  <strong>{t("tripWorkspace.route.emptyTitle")}</strong>
                  <span>{t("tripWorkspace.route.emptyText")}</span>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<Plus size={15} />}
                  onClick={handleAddStop}
                >
                  {t("tripWorkspace.route.addFirstStop")}
                </Button>
              </div>
            )}
            <DndContext sensors={routeSensors} collisionDetection={closestCenter} onDragEnd={handleRouteDragEnd}>
              <SortableContext items={stops.map((stop) => stop.id)} strategy={verticalListSortingStrategy}>
                {stops.map((stop, index) => (
                  <SortableTimelineItem
                    key={stop.id}
                    stop={stop}
                    disabled={editing.reorderingStops || stop.type === "free-day"}
                    label={t("tripWorkspace.route.reorderStop")}
                  >
                    <div className={styles.timelineRail} aria-hidden>
                      <span
                        className={cn(
                          styles.timelineDot,
                          stop.type === "accommodation" && styles.timelineDotAccommodation,
                          stop.type === "restaurant" && styles.timelineDotRestaurant,
                          stop.id === activeStopId && styles.timelineDotActive
                        )}
                      />
                      {index < stops.length - 1 && <span className={styles.timelineLine} />}
                    </div>

                    <div className={styles.timelineContent}>
                      <RouteStopCard
                        stop={stop}
                        index={index + 1}
                        time={stopTimes[stop.id] ?? stop.time}
                        isActive={stop.id === activeStopId}
                        imageFailed={failedStopImageIds.has(stop.id)}
                        mapsMenuOpen={mapsMenuStopId === stop.id}
                        onActivate={() => setActiveStopId(stop.id)}
                        onImageError={() => markImageFailed(stop.id)}
                        onMapsMenuChange={(open) => setMapsMenuStopId(open ? stop.id : null)}
                        onOpenInMaps={(provider) => openStopInExternalMap(stop, provider)}
                        onOpenMenu={() => setMenuStop(stop)}
                        onTagClick={(tagId) => handleTagClick(tagId, stop)}
                      />
                      {displayLegs[index] && (
                        <RouteLegBlock leg={displayLegs[index]!} onClick={() => editing.legPicker.open(index)} />
                      )}
                    </div>
                  </SortableTimelineItem>
                ))}
              </SortableContext>
            </DndContext>
          </div>
        </section>

        <section
          ref={mapPanelRef}
          className={cn(styles.mapPanel, isMobile && mobileView === "list" && styles.hiddenMobile)}
          data-alesya-target="route-map"
          aria-label={t("tripWorkspace.route.map")}
        >
          {(!isMobile || mobileView === "map") && (
            <TripRouteMap
              stops={routeMapStops}
              legs={
                originStop && firstRealStop && originLegSegments[0]
                  ? [
                      {
                        id: `leg-${ORIGIN_STOP_ID}-${firstRealStop.id}`,
                        fromStopId: ORIGIN_STOP_ID,
                        toStopId: firstRealStop.id,
                        mode: originLegSegments[0].mode,
                        duration: originLegSegments[0].duration,
                        distance: originLegSegments[0].distance,
                      },
                      ...displayLegs,
                    ]
                  : displayLegs
              }
              activeStopId={activeStopId}
              onStopSelect={handleMapStopSelect}
              onStopDetails={handleMapStopDetails}
              onStopReorder={handleMapStopReorder}
              participantPlans={participantPlans}
              suggestions={nearby.suggestions}
              activeSuggestionId={nearby.activeSuggestionId}
              suggestionBusyId={nearby.suggestionBusyId}
              onSuggestionSelect={handleMapSuggestionSelect}
              onSuggestionAdd={nearby.addSuggestion}
              onSuggestionDismiss={nearby.dismissSuggestion}
              onRouteGeometryChange={nearby.onRouteGeometryChange}
            />
          )}
        </section>
      </div>

      <StopMenuDialog
        stop={menuStop}
        onClose={() => setMenuStop(null)}
        onEditTime={(stop) => {
          setMenuStop(null);
          editing.timeEditor.open(stop);
        }}
        onOpenInMaps={(stop, provider) => {
          setActiveStopId(stop.id);
          openStopInExternalMap(stop, provider);
          setMenuStop(null);
        }}
        onRemove={(stop) => {
          setMenuStop(null);
          void editing.removeStop(stop);
        }}
      />
      <StopDetailsDialog
        stop={detailStop}
        time={detailStop ? stopTimes[detailStop.id] ?? detailStop.time : ""}
        imageFailed={detailStop ? failedStopImageIds.has(detailStop.id) : false}
        onClose={() => setDetailStop(null)}
        onImageError={() => detailStop && markImageFailed(detailStop.id)}
        onOpenInMaps={openStopInExternalMap}
      />
      <StopTimeDialog editor={editing.timeEditor} />
      <LegTransportDialog picker={editing.legPicker} stops={stops} displayLegs={displayLegs} />
    </div>
  );
}
