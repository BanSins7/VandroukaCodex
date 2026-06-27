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
  Bot,
  User,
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

type RouteCommandMode = "append" | "replace" | "remove" | "reorder" | "none";

interface RouteCommand {
  mode: RouteCommandMode;
  placeIds: string[];
}

const ROUTE_COMMAND_RE = /ROUTE_COMMAND\s*:\s*(\{[\s\S]*?\})/i;
const ROUTE_ID_RE = /\b[a-z0-9]+-[a-z0-9-]+\b/g;

function uniqueValidPlaceIds(ids: string[]) {
  const seen = new Set<string>();
  return ids.filter((id) => {
    if (!isValidPlaceId(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function stripRouteCommand(text: string) {
  return text.replace(/ROUTE_COMMAND[\s\S]*$/i, "").trim();
}

function getMentionedPlaceIds(text: string) {
  const lower = text.toLowerCase();
  const byId = text.match(ROUTE_ID_RE) ?? [];
  const byName = TOP_BELARUS_ATTRACTIONS.filter((place) => {
    const names = [place.name, place.nameEn]
      .filter(Boolean)
      .map((name) => String(name).toLowerCase());
    return names.some((name) => name.length > 3 && lower.includes(name));
  }).map((place) => place.id);
  return uniqueValidPlaceIds([...byId, ...byName]);
}

function getAlesyaAvailableAttractions(
  userText: string,
  currentRouteIds: string[],
  recommendedIds: string[],
) {
  const lower = userText.toLowerCase();
  const words = lower
    .split(/[^\p{L}\p{N}-]+/u)
    .filter((word) => word.length > 3);
  const routeSet = new Set(currentRouteIds);
  const recommendedSet = new Set(recommendedIds);
  const categoryHints: Array<[string[], string[]]> = [
    [
      ["castle", "palace", "fortress", "estate"],
      ["castle", "замок", "дворец", "крепост", "усадь", "истор"],
    ],
    [["nature"], ["nature", "озеро", "лес", "парк", "природ", "lake"]],
    [["museum"], ["museum", "музей", "культура"]],
    [["church"], ["church", "церк", "костел", "храм", "монастыр"]],
    [["industrial"], ["industrial", "завод", "фабрик", "техно"]],
  ];
  const hintedCategories = categoryHints
    .filter(([, hints]) => hints.some((hint) => lower.includes(hint)))
    .flatMap(([categories]) => categories);

  const ranked = TOP_BELARUS_ATTRACTIONS.map((place, index) => {
    const name = `${place.name} ${place.nameEn ?? ""}`.toLowerCase();
    const city = String(place.city ?? "").toLowerCase();
    const category = String(place.category ?? "").toLowerCase();
    let score = 0;

    if (routeSet.has(place.id)) score += 100;
    if (recommendedSet.has(place.id)) score += 70;
    if (words.some((word) => name.includes(word))) score += 60;
    if (city && lower.includes(city)) score += 45;
    if (
      hintedCategories.some((hint) => category.includes(hint))
    ) {
      score += 35;
    }

    return { place, score, index };
  }).sort((a, b) => b.score - a.score || a.index - b.index);

  const relevant = ranked.filter(({ score }) => score > 0);
  return (relevant.length > 0 ? relevant : ranked)
    .slice(0, 70)
    .map(({ place }) => place);
}

function parseRouteCommand(responseText: string, userText: string): RouteCommand {
  const commandMatch = responseText.match(ROUTE_COMMAND_RE);

  if (commandMatch) {
    try {
      const parsed = JSON.parse(commandMatch[1]) as Partial<RouteCommand>;
      const mode = parsed.mode;
      if (
        mode === "append" ||
        mode === "replace" ||
        mode === "remove" ||
        mode === "reorder" ||
        mode === "none"
      ) {
        return {
          mode,
          placeIds: uniqueValidPlaceIds(parsed.placeIds ?? []),
        };
      }
    } catch {
      // Fall back to text-based parsing below.
    }
  }

  const mentioned = getMentionedPlaceIds(`${userText}\n${responseText}`);
  if (mentioned.length === 0) return { mode: "none", placeIds: [] };

  const intentText = `${userText}\n${responseText}`.toLowerCase();
  if (/(удали|убери|убрать|remove|delete|without|без)/i.test(intentText)) {
    return { mode: "remove", placeIds: mentioned };
  }
  if (/(замени|поменяй|измени|пересобери|replace|change|rebuild)/i.test(intentText)) {
    return { mode: "replace", placeIds: mentioned };
  }
  if (/(переставь|порядок|сначала|после|до |reorder|move|order)/i.test(intentText)) {
    return { mode: "reorder", placeIds: mentioned };
  }

  return { mode: "append", placeIds: mentioned };
}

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
  onRemove,
  onOpenDetails,
}: {
  stop: RouteStop;
  attraction: Attraction | null;
  locale: string;
  isFirst: boolean;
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
      </div>

      <div
        className={styles.stopBody}
        role="button"
        tabIndex={0}
        onClick={onOpenDetails}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenDetails();
          }
        }}
        aria-label={`${t("onboarding.editStop")}: ${name}`}
      >
        <div className={styles.stopLeft}>
          <span className={styles.stopIndex}>{stop.order + 1}</span>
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
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label={t("onboarding.reorderStop")}
            title={t("onboarding.reorderStop")}
          >
            <GripVertical size={14} />
          </button>
          <button
            type="button"
            className={styles.stopIconBtn}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label={t("onboarding.removeFromRoute")}
            title={t("onboarding.removeFromRoute")}
          >
            <X size={15} />
          </button>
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
  const alesyaMessagesRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (alesyaMessagesRef.current) {
      alesyaMessagesRef.current.scrollTop =
        alesyaMessagesRef.current.scrollHeight;
    }
  }, [alesyaMessages, alesyaLoading]);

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

  const applyAlesyaRouteCommand = useCallback(
    (responseText: string, userText: string) => {
      const command = parseRouteCommand(responseText, userText);
      const currentIds = routeStops.map((stop) => stop.placeId);
      let nextIds = [...currentIds];

      if (command.mode === "append") {
        nextIds = uniqueValidPlaceIds([
          ...currentIds,
          ...command.placeIds,
        ]);
      } else if (command.mode === "replace") {
        nextIds = command.placeIds;
      } else if (command.mode === "remove") {
        const toRemove = new Set(command.placeIds);
        nextIds = currentIds.filter((id) => !toRemove.has(id));
      } else if (command.mode === "reorder") {
        const requested = command.placeIds.filter((id) =>
          currentIds.includes(id),
        );
        nextIds = uniqueValidPlaceIds([
          ...requested,
          ...currentIds.filter((id) => !requested.includes(id)),
        ]);
      }

      const changed =
        nextIds.length !== currentIds.length ||
        nextIds.some((id, idx) => id !== currentIds[idx]);

      if (!changed) return "";

      onRoutePlanningChange({
        ...routePlanning,
        lastAlesyaQuery: userText,
        selectedRouteStops: nextIds.map((placeId, order) => ({
          placeId,
          order,
        })),
      });

      if (command.mode === "remove") {
        return locale === "en"
          ? "Removed matching stops from the route."
          : "Убрала подходящие точки из маршрута.";
      }

      if (command.mode === "replace") {
        return locale === "en"
          ? "Rebuilt the route from matching database places."
          : "Пересобрала маршрут из подходящих точек базы.";
      }

      if (command.mode === "reorder") {
        return locale === "en"
          ? "Updated the stop order."
          : "Обновила порядок точек.";
      }

      return locale === "en"
        ? "Added matching places from the database."
        : "Добавила подходящие точки из базы.";
    },
    [locale, onRoutePlanningChange, routePlanning, routeStops],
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

    const availableAttractions = getAlesyaAvailableAttractions(
      text,
      routePlaceIds,
      routePlanning.recommendedPlaceIds,
    );
    const availablePlaces = availableAttractions.map(
      (a) =>
        `id: ${a.id}, name: ${a.nameEn || a.name}, category: ${a.category}, city: ${a.city}`,
    ).join("\n");
    const currentRoute = routePlaceIds
      .map((id, idx) => {
        const place = getAttractionById(id);
        return `${idx + 1}. id: ${id}, name: ${
          place ? getAttractionDisplayName(place, i18n.language) : id
        }`;
      })
      .join("\n");

    const history = alesyaMessages
      .filter((m) => m.id !== "welcome")
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch("/api/ai/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `[ROUTE PLANNING] ${text}

Current route:
${currentRoute || "No stops yet"}

Available database places:
${availablePlaces}

You are Alesya inside the route map step. Help conversationally, but if the user asks to add, remove, replace, rebuild, or reorder route stops, append exactly one final machine-readable line:
ROUTE_COMMAND:{"mode":"append|replace|remove|reorder|none","placeIds":["existing-place-id"]}

Rules:
- Use only ids from Available database places.
- Never invent place ids or places.
- "append" adds listed places to the current route.
- "remove" removes listed places from the current route.
- "replace" rebuilds the route to exactly the listed places.
- "reorder" puts listed existing route ids first, then keeps the rest.
- If no route change is needed, use mode "none" and an empty placeIds array.
- Keep the visible answer short and friendly.`,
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
                    ? {
                        ...m,
                        content:
                          stripRouteCommand(fullText) ||
                          fullText,
                      }
                    : m,
                ),
              );
            }
          } catch {
            // skip
          }
        }
      }

      const displayText = stripRouteCommand(fullText);
      const actionNote = applyAlesyaRouteCommand(fullText, text);
      const finalText = [displayText, actionNote]
        .filter(Boolean)
        .join("\n\n");

      setAlesyaMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content:
                  finalText ||
                  (locale === "en"
                    ? "Done."
                    : "Готово."),
              }
            : m,
        ),
      );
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
    routePlaceIds,
    routePlanning.recommendedPlaceIds,
    selectedTripGoal,
    departureLocation,
    travelDates,
    i18n.language,
    t,
    locale,
    applyAlesyaRouteCommand,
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
            <div
              className={styles.alesyaMessages}
              ref={alesyaMessagesRef}
            >
              {alesyaMessages.slice(-3).map((msg) => (
                <div
                  key={msg.id}
                  className={`${styles.alesyaMsg} ${
                    msg.role === "user"
                      ? styles.alesyaMsgUser
                      : ""
                  }`}
                >
                  <span className={styles.alesyaMsgAvatar}>
                    {msg.role === "assistant" ? (
                      <Bot size={14} />
                    ) : (
                      <User size={14} />
                    )}
                  </span>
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
            <Sparkles
              size={17}
              className={styles.alesyaInputIcon}
              aria-hidden="true"
            />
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
