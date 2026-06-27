"use client";

import {
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from "react";
import { useTranslation } from "react-i18next";
import {
  GripVertical,
  Plus,
  Minus,
  Navigation,
  X,
  Send,
  Loader2,
  Sparkles,
  Clock,
  Banknote,
  ChevronUp,
  ChevronDown,
  Eye,
} from "lucide-react";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  TOP_BELARUS_ATTRACTIONS,
  getAttractionById,
  type Attraction,
} from "@/constants/attractions";
import {
  generateRoute,
  getAttractionDisplayName,
  mapAttractionCategoryToLabel,
  isValidPlaceId,
} from "./routeGenerator";
import { RoutePlaceModal } from "./RoutePlaceModal";
import type {
  DepartureLocation,
  TravelDates,
  TripGoal,
  RouteStop,
  RoutePlanningState,
} from "./onboardingTypes";
import styles from "./RoutePlanningStep.module.scss";

const LEAFLET_CSS_HREF =
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

const MINSK_LAT = 53.9006;
const MINSK_LNG = 27.559;

interface RoutePlanningStepProps {
  departureLocation: DepartureLocation;
  selectedTripGoal: TripGoal;
  travelDates: TravelDates;
  routePlanning: RoutePlanningState;
  onRoutePlanningChange: (state: RoutePlanningState) => void;
}

function SortableStop({
  stop,
  attraction,
  locale,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onRemove,
  onOpenDetails,
}: {
  stop: RouteStop;
  attraction: Attraction | null;
  locale: string;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onOpenDetails: () => void;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stop.placeId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const name = attraction
    ? getAttractionDisplayName(attraction, locale)
    : stop.placeId;

  const durationLabel = attraction?.estimatedTime || "";
  const subtitle = isFirst
    ? t("onboarding.startingPoint")
    : durationLabel || "";

  return (
    <div ref={setNodeRef} style={style} className={styles.stopCard}>
      <div className={styles.stopTimeline}>
        <div className={styles.stopDot} />
        {!isLast && <div className={styles.stopLine} />}
      </div>

      <div className={styles.stopBody}>
        <div className={styles.stopLeft}>
          <span className={styles.stopIndex}>{stop.order + 1}</span>
          {attraction?.image ? (
            <img
              src={attraction.image}
              alt={name}
              className={styles.stopThumb}
              loading="lazy"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          ) : (
            <div className={styles.stopThumbFallback} />
          )}
        </div>
        <div className={styles.stopInfo}>
          <span className={styles.stopName}>{name}</span>
          {subtitle && (
            <span className={styles.stopSubtitle}>{subtitle}</span>
          )}
        </div>
        <div className={styles.stopActions}>
          <button
            type="button"
            className={styles.stopIconBtn}
            onClick={onOpenDetails}
            aria-label={t("onboarding.editStop")}
            title={t("onboarding.editStop")}
          >
            <Eye size={14} />
          </button>
          {!isFirst && !isLast && (
            <button
              type="button"
              className={styles.stopIconBtn}
              onClick={onMoveUp}
              disabled={isFirst}
              aria-label="Move up"
              title="Move up"
            >
              <ChevronUp size={14} />
            </button>
          )}
          {!isLast && (
            <button
              type="button"
              className={styles.stopIconBtn}
              onClick={onMoveDown}
              disabled={isLast}
              aria-label="Move down"
              title="Move down"
            >
              <ChevronDown size={14} />
            </button>
          )}
          <button
            type="button"
            className={styles.stopIconBtn}
            {...attributes}
            {...listeners}
            aria-label={t("onboarding.reorderStop")}
            title={t("onboarding.reorderStop")}
          >
            <GripVertical size={14} />
          </button>
          {!isFirst && (
            <button
              type="button"
              className={styles.stopIconBtn}
              onClick={onRemove}
              aria-label={t("onboarding.removeFromRoute")}
              title={t("onboarding.removeFromRoute")}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DiscoverCard({
  attraction,
  locale,
  isInRoute,
  onAddToRoute,
  onOpenDetails,
}: {
  attraction: Attraction;
  locale: string;
  isInRoute: boolean;
  onAddToRoute: () => void;
  onOpenDetails: () => void;
}) {
  const { t } = useTranslation();
  const name = getAttractionDisplayName(attraction, locale);
  const catLabel = mapAttractionCategoryToLabel(attraction.category);

  const reasonText = useMemo(() => {
    const desc =
      locale === "en"
        ? attraction.descriptionEn
        : attraction.description;
    if (!desc) return "";
    const sentences = desc.split(/[.]/);
    const firstSentence = sentences[0]?.trim() || "";
    const maxLen = 100;
    if (firstSentence.length <= maxLen) return firstSentence;
    return (
      firstSentence.slice(
        0,
        firstSentence.lastIndexOf(" ", maxLen),
      ) + "..."
    );
  }, [attraction, locale]);

  const estimatedTime = attraction.estimatedTime || "";
  const fee =
    attraction.entryFee != null && attraction.entryFee > 0
      ? `${attraction.entryFee} BYN`
      : attraction.entryFee === 0
        ? t("onboarding.free")
        : null;

  return (
    <div className={styles.discoverCard}>
      <div
        className={styles.discoverImgWrap}
        onClick={onOpenDetails}
        role="button"
        tabIndex={0}
        onKeyDown={(e) =>
          e.key === "Enter" && onOpenDetails()
        }
      >
        {attraction.image ? (
          <img
            src={attraction.image}
            alt={name}
            className={styles.discoverImage}
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display =
                "none";
            }}
          />
        ) : (
          <div className={styles.discoverImageFallback} />
        )}
        <span className={styles.discoverCategory}>
          {catLabel}
        </span>
      </div>
      <div className={styles.discoverBody}>
        <span className={styles.discoverTitle} onClick={onOpenDetails} role="button" tabIndex={0}>{name}</span>
        {reasonText && (
          <p className={styles.discoverReason}>{reasonText}</p>
        )}
        <div className={styles.discoverMeta}>
          {estimatedTime && (
            <span className={styles.discoverMetaItem}>
              <Clock size={11} /> {estimatedTime}
            </span>
          )}
          {fee && (
            <span className={styles.discoverMetaItem}>
              <Banknote size={11} /> {fee}
            </span>
          )}
        </div>
        <button
          type="button"
          className={styles.discoverAddBtn}
          disabled={isInRoute}
          onClick={(e) => {
            e.stopPropagation();
            if (!isInRoute) onAddToRoute();
          }}
        >
          {isInRoute
            ? t("onboarding.alreadyInRoute")
            : t("onboarding.addToRoute")}
        </button>
      </div>
    </div>
  );
}

export function RoutePlanningStep({
  departureLocation,
  selectedTripGoal,
  travelDates,
  routePlanning,
  onRoutePlanningChange,
}: RoutePlanningStepProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const [alesyaInput, setAlesyaInput] = useState("");
  const [alesyaLoading, setAlesyaLoading] = useState(false);
  const [alesyaMessages, setAlesyaMessages] = useState<
    {
      id: string;
      role: "user" | "assistant";
      content: string;
    }[]
  >([]);

  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<unknown>(null);
  const markersRef = useRef<unknown[]>([]);

  const routeStops = routePlanning.selectedRouteStops;
  const routePlaceIds = useMemo(
    () => routeStops.map((s) => s.placeId),
    [routeStops],
  );

  const recommendedAttractions = useMemo(() => {
    return routePlanning.recommendedPlaceIds
      .map((id) => getAttractionById(id))
      .filter((a): a is Attraction => a !== undefined)
      .slice(0, 4);
  }, [routePlanning.recommendedPlaceIds]);

  const initializedRef = useRef(false);
  useEffect(() => {
    if (!initializedRef.current && routeStops.length === 0) {
      initializedRef.current = true;
      const { routePlaceIds, recommendedIds } = generateRoute(
        selectedTripGoal,
        departureLocation,
        travelDates,
      );
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: routePlaceIds.map((id, i) => ({
          placeId: id,
          order: i,
        })),
        recommendedPlaceIds: recommendedIds,
      });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    async function initMap() {
      if (!mapRef.current) return;

      const leaflet = await import("leaflet");
      const L = (leaflet.default ?? leaflet) as typeof import("leaflet");

      if (
        !document.querySelector(
          `link[href="${LEAFLET_CSS_HREF}"]`,
        )
      ) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = LEAFLET_CSS_HREF;
        link.crossOrigin = "";
        document.head.appendChild(link);
      }

      if (mapInstanceRef.current) {
        (mapInstanceRef.current as import("leaflet").Map).remove();
        mapInstanceRef.current = null;
      }

      const centerLat = departureLocation.lat ?? MINSK_LAT;
      const centerLng = departureLocation.lng ?? MINSK_LNG;

      const map = L.map(mapRef.current, {
        center: [centerLat, centerLng],
        zoom: 7,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        { maxZoom: 19 },
      ).addTo(map);

      mapInstanceRef.current = map;

      setTimeout(() => map.invalidateSize(), 200);
    }

    initMap();

    return () => {
      if (mapInstanceRef.current) {
        (mapInstanceRef.current as import("leaflet").Map).remove();
        mapInstanceRef.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mapInstanceRef.current) return;

    const map = mapInstanceRef.current as import("leaflet").Map;

    import("leaflet").then((leaflet) => {
      const L = (leaflet.default ?? leaflet) as typeof import("leaflet");

      (markersRef.current as L.Layer[]).forEach((m) =>
        m.remove(),
      );
      markersRef.current = [];

      const attractions = routePlaceIds
        .map((id) => getAttractionById(id))
        .filter(
          (a): a is Attraction => a !== undefined,
        );

      attractions.forEach((a, idx) => {
        const numIcon = L.divIcon({
          className: styles.markerWrap,
          html: `<div class="${styles.markerDot}"><span class="${styles.markerNum}">${idx + 1}</span></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const marker = L.marker(a.coordinates, {
          icon: numIcon,
        })
          .addTo(map)
          .bindPopup(
            `<strong>${getAttractionDisplayName(a, i18n.language)}</strong><br/>${a.estimatedTime || ""}`,
          );
        (markersRef.current as L.Layer[]).push(
          marker,
        );
      });

      if (attractions.length > 1) {
        const latLngs = attractions.map(
          (a) => a.coordinates as [number, number],
        );
        const polyline = L.polyline(latLngs, {
          color: "#8A5A78",
          weight: 3,
          opacity: 0.7,
          dashArray: "8, 6",
        }).addTo(map);
        (markersRef.current as L.Layer[]).push(
          polyline,
        );

        const bounds = L.latLngBounds(latLngs);
        map.fitBounds(bounds, { padding: [40, 40] });
      } else if (attractions.length === 1) {
        map.setView(attractions[0].coordinates, 10);
      }
    });
  }, [routePlaceIds, i18n.language]);

  const handleZoomIn = useCallback(() => {
    const map = mapInstanceRef.current as import("leaflet").Map | null;
    if (map) map.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    const map = mapInstanceRef.current as import("leaflet").Map | null;
    if (map) map.zoomOut();
  }, []);

  const handleLocate = useCallback(() => {
    const map = mapInstanceRef.current as import("leaflet").Map | null;
    if (!map) return;
    const lat = departureLocation.lat ?? MINSK_LAT;
    const lng = departureLocation.lng ?? MINSK_LNG;
    map.setView([lat, lng], 10);
  }, [departureLocation]);

  const addToRoute = useCallback(
    (placeId: string) => {
      if (routePlaceIds.includes(placeId)) return;
      const newStops = [
        ...routeStops,
        { placeId, order: routeStops.length },
      ];
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: newStops,
      });
    },
    [
      routeStops,
      routePlaceIds,
      routePlanning,
      onRoutePlanningChange,
    ],
  );

  const removeFromRoute = useCallback(
    (placeId: string) => {
      const newStops = routeStops
        .filter((s) => s.placeId !== placeId)
        .map((s, i) => ({ ...s, order: i }));
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: newStops,
      });
    },
    [routeStops, routePlanning, onRoutePlanningChange],
  );

  const reorderStops = useCallback(
    (oldIndex: number, newIndex: number) => {
      const reordered = arrayMove(
        routeStops,
        oldIndex,
        newIndex,
      ).map((s, i) => ({ ...s, order: i }));
      onRoutePlanningChange({
        ...routePlanning,
        selectedRouteStops: reordered,
      });
    },
    [routeStops, routePlanning, onRoutePlanningChange],
  );

  const moveStopUp = useCallback(
    (index: number) => {
      if (index <= 0) return;
      reorderStops(index, index - 1);
    },
    [reorderStops],
  );

  const moveStopDown = useCallback(
    (index: number) => {
      if (index >= routeStops.length - 1) return;
      reorderStops(index, index + 1);
    },
    [reorderStops, routeStops.length],
  );

  const openDetails = useCallback(
    (placeId: string) => {
      onRoutePlanningChange({
        ...routePlanning,
        selectedPlaceModalId: placeId,
      });
    },
    [routePlanning, onRoutePlanningChange],
  );

  const closeModal = useCallback(() => {
    onRoutePlanningChange({
      ...routePlanning,
      selectedPlaceModalId: null,
    });
  }, [routePlanning, onRoutePlanningChange]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = routeStops.findIndex(
        (s) => s.placeId === active.id,
      );
      const newIndex = routeStops.findIndex(
        (s) => s.placeId === over.id,
      );
      if (oldIndex !== -1 && newIndex !== -1) {
        reorderStops(oldIndex, newIndex);
      }
    },
    [routeStops, reorderStops],
  );

  const handleAlesyaSend = useCallback(async () => {
    const text = alesyaInput.trim();
    if (!text || alesyaLoading) return;

    setAlesyaMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: "user",
        content: text,
      },
    ]);
    setAlesyaInput("");
    setAlesyaLoading(true);

    onRoutePlanningChange({
      ...routePlanning,
      lastAlesyaQuery: text,
    });

    const availablePlaces = TOP_BELARUS_ATTRACTIONS.map(
      (a) =>
        `id: ${a.id}, name: ${a.nameEn || a.name}, category: ${a.category}, city: ${a.city}`,
    ).join("\n");

    const history = alesyaMessages
      .filter((m) => m.id !== "welcome")
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch("/api/ai/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `[ROUTE PLANNING] ${text}\n\nCurrent route: ${routePlaceIds.join(", ")}\nAvailable places:\n${availablePlaces}\n\nIMPORTANT: Return only existing place IDs from the list above. Never invent places.`,
          conversationHistory: history,
          context: {
            step: "Route Planning",
            tripGoal: selectedTripGoal,
            departureCity:
              departureLocation.city || "Minsk",
            dateRange: `${travelDates.departureDate} - ${travelDates.returnDate}`,
            language: i18n.language,
          },
        }),
      });

      if (!res.ok || !res.body) throw new Error("API error");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      const assistantId = `a-${Date.now()}`;

      setAlesyaMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          content: "",
        },
      ]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, {
          stream: true,
        });
        const lines = chunk.split("\n");
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") break;
          try {
            const parsed = JSON.parse(data);
            const token =
              parsed.choices?.[0]?.delta?.content ?? "";
            if (token) {
              fullText += token;
              setAlesyaMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: fullText }
                    : m,
                ),
              );
            }
          } catch {
            // skip
          }
        }
      }

      const suggestedIds =
        fullText.match(/\b[a-z0-9]+-[a-z0-9-]+/g) ?? [];
      for (const sid of suggestedIds) {
        if (
          isValidPlaceId(sid) &&
          !routePlaceIds.includes(sid)
        ) {
          addToRoute(sid);
          break;
        }
      }
    } catch {
      setAlesyaMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: t("onboarding.alesyaError"),
        },
      ]);
    } finally {
      setAlesyaLoading(false);
    }
  }, [
    alesyaInput,
    alesyaLoading,
    alesyaMessages,
    routePlanning,
    routePlaceIds,
    selectedTripGoal,
    departureLocation,
    travelDates,
    i18n.language,
    t,
    onRoutePlanningChange,
    addToRoute,
  ]);

  const alesyaPlaceholder = t(
    "onboarding.alesyaRoutePlaceholder",
    { city: departureLocation.city || "Brest" },
  );

  return (
    <div className={styles.root}>
      <div className={styles.mapSide}>
        <div ref={mapRef} className={styles.mapContainer} />

        <div className={styles.mapControls}>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleZoomIn}
            aria-label="Zoom in"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleZoomOut}
            aria-label="Zoom out"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className={styles.mapCtrlBtn}
            onClick={handleLocate}
            aria-label="Locate"
          >
            <Navigation size={14} />
          </button>
        </div>
      </div>

      <div className={styles.panelSide}>
        <div className={styles.panelScroll}>
          <div className={styles.panelHeader}>
            <h1 className={styles.panelTitle}>
              {t("onboarding.planYourRoute")}
            </h1>
            <p className={styles.panelSubtitle}>
              {t("onboarding.planYourRouteSubtitle")}
            </p>
          </div>

          <div className={styles.routeSection}>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={routeStops.map((s) => s.placeId)}
                strategy={verticalListSortingStrategy}
              >
                <div className={styles.stopsList}>
                  {routeStops.map((stop, idx) => {
                    const attraction = getAttractionById(
                      stop.placeId,
                    );
                    return (
                      <SortableStop
                        key={stop.placeId}
                        stop={stop}
                        attraction={attraction ?? null}
                        locale={locale}
                        isFirst={idx === 0}
                        isLast={idx === routeStops.length - 1}
                        onMoveUp={() => moveStopUp(idx)}
                        onMoveDown={() => moveStopDown(idx)}
                        onRemove={() =>
                          removeFromRoute(stop.placeId)
                        }
                        onOpenDetails={() =>
                          openDetails(stop.placeId)
                        }
                      />
                    );
                  })}
                </div>
              </SortableContext>
            </DndContext>
          </div>

          {recommendedAttractions.length > 0 && (
            <div className={styles.discoverSection}>
              <div className={styles.discoverHeader}>
                <div className={styles.discoverHeaderLeft}>
                  <span className={styles.discoverLabel}>
                    {t(
                      "onboarding.discoverPlaces",
                    )}
                  </span>
                  <span className={styles.discoverTag}>
                    <Sparkles size={12} />{" "}
                    {t("onboarding.alesyaPicks")}
                  </span>
                </div>
              </div>
              <div className={styles.discoverGrid}>
                {recommendedAttractions.map((a) => (
                  <DiscoverCard
                    key={a.id}
                    attraction={a}
                    locale={locale}
                    isInRoute={routePlaceIds.includes(a.id)}
                    onAddToRoute={() => addToRoute(a.id)}
                    onOpenDetails={() => openDetails(a.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className={styles.alesyaBar}>
          {alesyaMessages.length > 0 && (
            <div className={styles.alesyaMessages}>
              {alesyaMessages.slice(-3).map((msg) => (
                <div
                  key={msg.id}
                  className={`${styles.alesyaMsg} ${
                    msg.role === "user"
                      ? styles.alesyaMsgUser
                      : ""
                  }`}
                >
                  {msg.role === "assistant" && (
                    <span className={styles.alesyaMsgAvatar}>
                      A
                    </span>
                  )}
                  <span className={styles.alesyaMsgBubble}>
                    {msg.content ||
                      (alesyaLoading &&
                      msg.role === "assistant" ? (
                        <Loader2
                          size={14}
                          className={styles.spin}
                        />
                      ) : null)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className={styles.alesyaInputRow}>
            <input
              type="text"
              className={styles.alesyaInput}
              placeholder={alesyaPlaceholder}
              value={alesyaInput}
              onChange={(e) =>
                setAlesyaInput(e.target.value)
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleAlesyaSend();
                }
              }}
              disabled={alesyaLoading}
            />
            <button
              type="button"
              className={styles.alesyaSendBtn}
              onClick={handleAlesyaSend}
              disabled={
                alesyaLoading || !alesyaInput.trim()
              }
              aria-label={t("onboarding.alesyaSend")}
            >
              {alesyaLoading ? (
                <Loader2
                  size={18}
                  className={styles.spin}
                />
              ) : (
                <Send size={18} />
              )}
            </button>
          </div>
        </div>
      </div>

      {routePlanning.selectedPlaceModalId && (
        <RoutePlaceModal
          placeId={routePlanning.selectedPlaceModalId}
          departure={departureLocation}
          isInRoute={routePlaceIds.includes(
            routePlanning.selectedPlaceModalId,
          )}
          onAddToRoute={addToRoute}
          onRemoveFromRoute={removeFromRoute}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
