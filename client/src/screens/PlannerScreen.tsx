"use client";

import { useState, useMemo, useEffect, useCallback, lazy, Suspense } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  Search, Grid3x3, List as ListIcon, Star, Check, Lock,
  ArrowUpDown, MapPin, Clock, ThumbsUp, Calendar, X as XIcon,
  Route, ChevronLeft, ChevronRight,
} from "lucide-react";
import { Badge } from "../components/ui";
import { useActivitiesStore } from "../store/activitiesStore";
import type { Activity } from "../types";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { useRouteStore } from "../store/routeStore";
import { useTripsStore, TripMember } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import { ExportMenu } from "../components/ExportMenu";
import { PlaceDetailsModal } from "../components/PlaceDetailsModal";
import styles from "./PlannerScreen.module.scss";

const ItineraryScreen = lazy(() =>
  import("./ItineraryScreen").then((m) => ({ default: m.ItineraryScreen }))
);

type ViewMode = "grid" | "list";
type Category = "all" | "culture" | "food" | "nature" | "entertainment" | "other";
type SortKey = "default" | "price-asc" | "price-desc" | "rating-desc" | "name-asc" | "votes-desc";
type Tab = "activities" | "itinerary";

const PAGE_SIZE = 24;

// ── Category emoji placeholder mapping ───────────────────────────────────────
const SUBCATEGORY_EMOJI: Record<string, string> = {
  castle: "🏰",
  palace: "🏰",
  fortress: "🏰",
  church: "⛪",
  religious: "⛪",
  monastery: "⛪",
  museum: "🏛️",
  memorial: "🗿",
  nature: "🌲",
  park: "🌲",
  forest: "🌲",
  lake: "🌊",
  river: "🌊",
  canal: "🌊",
  industrial: "🏭",
  estate: "🏰",
  city: "🏛️",
  food: "🍽️",
  restaurant: "🍽️",
  cafe: "🍽️",
  hotel: "🏨",
  transport: "🚉",
  station: "🚉",
  theater: "🎪",
  circus: "🎪",
  entertainment: "🎪",
};

const CATEGORY_EMOJI: Record<Category, string> = {
  all: "📍",
  culture: "🏛️",
  food: "🍽️",
  nature: "🌲",
  entertainment: "🎪",
  other: "📍",
};

function getEmojiForActivity(activity: Activity): string {
  if (activity.subcategory && SUBCATEGORY_EMOJI[activity.subcategory]) {
    return SUBCATEGORY_EMOJI[activity.subcategory];
  }
  return CATEGORY_EMOJI[activity.category as Category] ?? "📍";
}

function makePlaceholderSvg(emoji: string): string {
  const encoded = encodeURIComponent(emoji);
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect width='400' height='300' fill='%231a1a2e'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-size='48'%3E${encoded}%3C/text%3E%3C/svg%3E`;
}

const CATEGORY_KEYS: Record<Category, string> = {
  all:           "planner.allCategories",
  culture:       "planner.culture",
  food:          "planner.food",
  nature:        "planner.nature",
  entertainment: "planner.entertainment",
  other:         "planner.other",
};

const SORT_KEYS: Record<SortKey, string> = {
  "default":     "planner.sortDefault",
  "price-asc":   "planner.sortPriceAsc",
  "price-desc":  "planner.sortPriceDesc",
  "rating-desc": "planner.sortRatingDesc",
  "name-asc":    "planner.sortNameAsc",
  "votes-desc":  "planner.sortVotesDesc",
};

export function PlannerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { features } = useSubscriptionStore();
  const { selectedActivities, addActivity, removeActivity } = useRouteStore();
  const { trips, activeTrip: activeTripId, voteActivity, unvoteActivity, setMemberActivitySelection } = useTripsStore();
  const { user } = useAuthStore();
  const activeTrip = trips.find(t => t.id === activeTripId) ?? null;

  const { activities: allActivities, fetch: fetchActivities } = useActivitiesStore();

  const [tab, setTab] = useState<Tab>("activities");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<Category>("all");
  const [selectedCity, setSelectedCity] = useState<string>("all");
  const [maxPrice, setMaxPrice] = useState(500);
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [detailsActivity, setDetailsActivity] = useState<Activity | null>(null);
  const [page, setPage] = useState(1);

  const handleImageError = useCallback((e: React.SyntheticEvent<HTMLImageElement>, activity: Activity) => {
    const img = e.currentTarget;
    const placeholder = makePlaceholderSvg(getEmojiForActivity(activity));
    if (img.src !== placeholder) {
      img.src = placeholder;
      img.classList.add(styles.imgError);
    }
  }, []);

  const handleImageLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    e.currentTarget.classList.remove(styles.imgLoading);
    e.currentTarget.classList.add(styles.imgLoaded);
  }, []);

  useEffect(() => { fetchActivities(); }, [fetchActivities]);

  useEffect(() => { setPage(1); }, [searchQuery, selectedCategory, selectedCity, maxPrice, sortKey]);

  // Города, доступные в базе активностей
  const availableCities = useMemo(
    () => [...new Set(allActivities.map((a) => a.city).filter(Boolean))] as string[],
    [allActivities]
  );

  // Получаем участников, которые выбрали данную активность
  const getMemberSelections = (activityId: string): TripMember[] => {
    if (!activeTrip?.route?.memberSelections) return [];
    return Object.entries(activeTrip.route.memberSelections)
      .filter(([, ids]) => ids.includes(activityId))
      .map(([userId]) => activeTrip.members.find((m) => m.id === userId))
      .filter((m): m is TripMember => m !== undefined);
  };

  const getVotes = (activityId: string) =>
    activeTrip?.activityVotes?.[activityId]?.length ?? 0;

  const hasVoted = (activityId: string) =>
    user ? (activeTrip?.activityVotes?.[activityId]?.includes(user.id) ?? false) : false;

  const handleVote = (e: React.MouseEvent, activityId: string) => {
    e.stopPropagation();
    if (!activeTrip || !user) {
      showToast.error(t("plannerExtra.needTrip"));
      return;
    }
    if (hasVoted(activityId)) {
      unvoteActivity(activeTrip.id, activityId, user.id);
    } else {
      voteActivity(activeTrip.id, activityId, user.id);
    }
  };

  // ── Filter + sort ─────────────────────────────────────────────────────────
  const filteredActivities = useMemo(() => {
    let list = allActivities.filter((a) => {
      const matchesSearch =
        searchQuery === "" ||
        a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (a.city ?? "").toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCategory = selectedCategory === "all" || a.category === selectedCategory;
      const matchesCity = selectedCity === "all" || (a.city ?? "") === selectedCity;
      const matchesPrice = a.price <= maxPrice;

      return matchesSearch && matchesCategory && matchesCity && matchesPrice;
    });

    switch (sortKey) {
      case "price-asc":   list = [...list].sort((a, b) => a.price - b.price); break;
      case "price-desc":  list = [...list].sort((a, b) => b.price - a.price); break;
      case "rating-desc": list = [...list].sort((a, b) => b.rating - a.rating); break;
      case "name-asc":    list = [...list].sort((a, b) => a.name.localeCompare(b.name, "ru")); break;
      case "votes-desc":  list = [...list].sort((a, b) => getVotes(b.id) - getVotes(a.id)); break;
    }

    return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allActivities, searchQuery, selectedCategory, selectedCity, maxPrice, sortKey, activeTrip?.activityVotes]);

  const totalPages = Math.max(1, Math.ceil(filteredActivities.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedActivities = filteredActivities.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // ── Budget ────────────────────────────────────────────────────────────────
  const totalBudget = useMemo(() =>
    selectedActivities.reduce((sum, id) => {
      const a = allActivities.find((x) => x.id === id);
      return sum + (a?.price ?? 0);
    }, 0),
  [selectedActivities, allActivities]);

  // ── Toggle ────────────────────────────────────────────────────────────────
  const handleToggleActivity = (activityId: string) => {
    const isSelected = selectedActivities.includes(activityId);
    if (isSelected) {
      removeActivity(activityId);
      if (activeTrip && user) setMemberActivitySelection(activeTrip.id, user.id, activityId, false);
      showToast.success(t("plannerExtra.removedFromRoute"));
    } else {
      const maxPoints = features.maxRoutePoints;
      if (maxPoints !== null && selectedActivities.length >= maxPoints) {
        showToast.error(`Достигнут лимит: ${maxPoints} точек. Обновите план.`);
        return;
      }
      const activity = allActivities.find((a) => a.id === activityId);
      if (activity) addActivity(activity);
      if (activeTrip && user) setMemberActivitySelection(activeTrip.id, user.id, activityId, true);
      showToast.success(t("plannerExtra.addedToRoute"));
    }
  };

  const maxPoints = features.maxRoutePoints;
  const limitReached = maxPoints !== null && selectedActivities.length >= maxPoints;

  return (
    <div className={styles.screen}>
      {/* ── Sidebar ── */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarSection}>
          <div className={styles.searchBox}>
            <Search />
            <input
              type="text"
              placeholder={t("planner.placeholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.sidebarSection}>
          <h3>{t("planner.city")}</h3>
          <div className={styles.citySelect}>
            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              aria-label={t("planner.cityFilter")}
            >
              <option value="all">{t("planner.allCities")}</option>
              {availableCities.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.sidebarSection}>
          <h3>{t("planner.category")}</h3>
          <div className={styles.filterGroup}>
            {(Object.keys(CATEGORY_KEYS) as Category[]).map((cat) => (
              <button
                key={cat}
                type="button"
                className={cn(styles.filterBtn, selectedCategory === cat && styles.active)}
                onClick={() => setSelectedCategory(cat)}
              >
                {t(CATEGORY_KEYS[cat])}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.sidebarSection}>
          <h3>{t("planner.maxBudget")}</h3>
          <input
            type="range"
            min="0"
            max="500"
            step="10"
            value={maxPrice}
            aria-label={t("planner.maxBudget")}
            title={t("planner.maxBudget")}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className={styles.budgetSlider}
          />
          <div className={styles.budgetRange}>
            <span>0 BYN</span>
            <span>{maxPrice} BYN</span>
          </div>
        </div>

        {maxPoints !== null && (
          <div className={styles.limitCard}>
            <div className={styles.limitHeader}>
              <span>{t("planner.selectedPoints")}</span>
              <span className={cn(styles.limitBadge, limitReached && styles.limitReached)}>
                {selectedActivities.length} / {maxPoints}
              </span>
            </div>
            <div className={styles.limitBar}>
              <div
                className={cn(styles.limitFill, limitReached && styles.limitFillDanger)}
                style={{ ["--limit-width" as string]: `${Math.min((selectedActivities.length / maxPoints) * 100, 100)}%` }}
              />
            </div>
            {limitReached && (
              <button
                type="button"
                className={styles.upgradeBtn}
                onClick={() => router.push("/dashboard/settings")}
              >
                <Lock />
                Обновить план
              </button>
            )}
          </div>
        )}

        <div className={styles.summaryCard}>
          <div className={styles.summaryLabel}>Общий бюджет</div>
          <div className={styles.summaryValue}>{totalBudget} BYN</div>
        </div>

        {selectedActivities.length > 0 && (
          <div className={styles.routePanel}>
            <h3>
              <Route size={12} />
              Маршрут <span>({selectedActivities.length})</span>
            </h3>
            <div className={styles.routeList}>
              {selectedActivities.map((id, idx) => {
                const a = allActivities.find((x) => x.id === id);
                if (!a) return null;
                return (
                  <div key={id} className={styles.routeItem}>
                    <span className={styles.routeNum}>{idx + 1}</span>
                    <span className={styles.routeItemName} title={a.name}>{a.name}</span>
                    <button
                      type="button"
                      className={styles.routeItemRemove}
                      onClick={() => {
                        removeActivity(id);
                        showToast.success(t("plannerExtra.removedFromRoute"));
                      }}
                      aria-label={`${t("planner.removeFromRoute")} ${a.name}`}
                    >
                      <XIcon size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </aside>

      {/* ── Main ── */}
      <main className={styles.main}>
        {/* Tab bar */}
        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "activities"}
            className={cn(styles.tab, tab === "activities" && styles.tabActive)}
            onClick={() => setTab("activities")}
          >
            <Search size={14} /> Активности
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "itinerary"}
            className={cn(styles.tab, tab === "itinerary" && styles.tabActive)}
            onClick={() => setTab("itinerary")}
          >
            <Calendar size={14} /> Расписание
          </button>
        </div>

        {tab === "itinerary" ? (
          <Suspense fallback={<div className={styles.emptyState}>Загрузка…</div>}>
            <ItineraryScreen activities={allActivities} />
          </Suspense>
        ) : (
        <>
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <span>
              {filteredActivities.length} мест, {selectedActivities.length} выбрано
            </span>
          </div>
          <div className={styles.toolbarRight}>
            {/* Export */}
            {selectedActivities.length > 0 && (
              <ExportMenu
                activities={selectedActivities
                  .map(id => {
                    const a = allActivities.find(x => x.id === id);
                    if (!a) return null;
                    return { name: a.name, category: a.category, price: a.price, duration: a.duration, city: a.city };
                  })
                  .filter(Boolean) as any[]}
                tripId={activeTrip?.id}
                tripName={activeTrip?.name}
                totalBudget={totalBudget}
              />
            )}
            {/* Sort */}
            <div className={styles.sortWrap}>              <ArrowUpDown size={13} className={styles.sortIcon} />
              <select
                className={styles.sortSelect}
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
                aria-label={t("planner.sort")}
              >
                {(Object.keys(SORT_KEYS) as SortKey[]).map((k) => (
                  <option key={k} value={k}>{t(SORT_KEYS[k])}</option>
                ))}
              </select>
            </div>

            {/* View toggle */}
            <div className={styles.viewToggle}>
              <button
                type="button"
                className={cn(styles.viewBtn, viewMode === "grid" && styles.active)}
                onClick={() => setViewMode("grid")}
                aria-label={t("planner.viewGrid")}
              >
                <Grid3x3 />
              </button>
              <button
                type="button"
                className={cn(styles.viewBtn, viewMode === "list" && styles.active)}
                onClick={() => setViewMode("list")}
                aria-label={t("planner.viewList")}
              >
                <ListIcon />
              </button>
            </div>
          </div>
        </div>

        {filteredActivities.length === 0 ? (
          <div className={styles.emptyState}>
            <Search size={32} className={styles.emptyIcon} />
            <p className={styles.emptyTitle}>{t("plannerExtra.nothingFound")}</p>
            <p className={styles.emptyHint}>{t("plannerExtra.nothingFoundHint")}</p>
          </div>
        ) : viewMode === "grid" ? (
          <div className={styles.grid}>
            {pagedActivities.map((activity) => {
              const isSelected = selectedActivities.includes(activity.id);
              return (
                <div
                  key={activity.id}
                  className={cn(styles.activityCard, isSelected && styles.selected)}
                  onClick={() => setDetailsActivity(activity)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && setDetailsActivity(activity)}
                  aria-label={activity.name}
                >
                  <div
                    className={styles.cardImage}
                    style={{ ["--placeholder-bg" as string]: `url("${makePlaceholderSvg(getEmojiForActivity(activity))}")` }}
                  >
                    <div className={styles.cardImagePlaceholder}>
                      {getEmojiForActivity(activity)}
                    </div>
                    <img
                      src={activity.image}
                      alt={activity.name}
                      loading="lazy"
                      className={styles.imgLoading}
                      onError={(e) => handleImageError(e, activity)}
                      onLoad={handleImageLoad}
                    />
                    <span className={styles.cardBadge}>
                        {t(CATEGORY_KEYS[activity.category as Category] ?? activity.category)}
                    </span>
                    <button
                      type="button"
                      className={cn(styles.selectBtn, isSelected && styles.selected)}
                      onClick={(e) => { e.stopPropagation(); handleToggleActivity(activity.id); }}
                      aria-label={isSelected ? t("planner.removeFromRoute") : t("planner.addToRoute")}
                    >
                      {isSelected ? <Check /> : <span>+</span>}
                    </button>
                  </div>
                  <div className={styles.cardBody}>
                    <div className={styles.cardTop}>
                      <h3 className={styles.cardTitle}>{activity.name}</h3>
                      <div className={styles.cardRating}>
                        <Star />
                        <span>{activity.rating}</span>
                      </div>
                    </div>
                    {activity.city && (
                      <div className={styles.cardCity}>
                        <MapPin size={11} />
                        {activity.city}
                      </div>
                    )}
                    <p className={styles.cardDesc}>{activity.description}</p>
                    <div className={styles.cardFooter}>
                      <span className={styles.cardPrice}>
                        {activity.price > 0 ? `${activity.price} BYN` : t("planner.freeActivity")}
                      </span>
                      <div className={styles.cardActions}>
                        {activity.duration && (
                          <Badge tone="neutral" size="sm">
                            <Clock size={10} /> {activity.duration}
                          </Badge>
                        )}
                        {activeTrip && (
                          <button
                            type="button"
                            className={cn(styles.voteBtn, hasVoted(activity.id) && styles.voted)}
                            onClick={(e) => handleVote(e, activity.id)}
                            aria-label={hasVoted(activity.id) ? t("planner.unvote") : t("planner.vote")}
                            title={hasVoted(activity.id) ? t("planner.unvote") : t("planner.vote")}
                          >
                            <ThumbsUp size={11} />
                            <span>{getVotes(activity.id)}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {activeTrip && (() => {
                      const selectors = getMemberSelections(activity.id);
                      if (selectors.length === 0) return null;
                      return (
                        <div className={styles.memberSelections}>
                          {selectors.slice(0, 4).map((m) => (
                            <img
                              key={m.id}
                              src={m.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.email}`}
                              alt={m.name}
                              title={`Выбрал(а) ${m.name}`}
                              className={styles.memberAvatar}
                            />
                          ))}
                          {selectors.length > 4 && (
                            <span className={styles.memberMore} title={`Ещё ${selectors.length - 4} участников`}>
                              +{selectors.length - 4}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    {/* Add to route / Show on map bottom button */}
                    {(isSelected || activeTrip) && (
                      <button
                        type="button"
                        className={cn(styles.cardActionBtn, isSelected && styles.cardActionBtnSelected)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isSelected) {
                            const [lat, lng] = activity.coordinates ?? [0, 0];
                            if (lat && lng) {
                              router.push(`/dashboard/map?lat=${lat}&lng=${lng}&name=${encodeURIComponent(activity.name)}`);
                            }
                          } else {
                            handleToggleActivity(activity.id);
                          }
                        }}
                      >
                        {isSelected ? (
                          <><MapPin size={12} />{t("planner.showOnMap")}</>
                        ) : (
                          <><Route size={12} />{t("planner.addToRoute")}</>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={styles.list}>
            {pagedActivities.map((activity) => {
              const isSelected = selectedActivities.includes(activity.id);
              return (
                <div
                  key={activity.id}
                  className={cn(styles.activityRow, isSelected && styles.selected)}
                  onClick={() => handleToggleActivity(activity.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && handleToggleActivity(activity.id)}
                  aria-pressed={isSelected}
                >
                  <div className={styles.rowImage}>
                    <div className={styles.rowImagePlaceholder}>
                      {getEmojiForActivity(activity)}
                    </div>
                    <img
                      src={activity.image}
                      alt={activity.name}
                      loading="lazy"
                      className={styles.imgLoading}
                      onError={(e) => handleImageError(e, activity)}
                      onLoad={handleImageLoad}
                    />
                  </div>
                  <div className={styles.rowBody}>
                    <div className={styles.rowTitle}>{activity.name}</div>
                    <div className={styles.rowMeta}>
                      <Badge tone="neutral" size="sm">
                      {t(CATEGORY_KEYS[activity.category as Category] ?? activity.category)}
                      </Badge>
                      {activity.city && (
                        <span className={styles.rowCity}>
                          <MapPin size={10} /> {activity.city}
                        </span>
                      )}
                      <span>
                        <Star size={10} /> {activity.rating}
                      </span>
                      {activity.duration && (
                        <span>
                          <Clock size={10} /> {activity.duration}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={styles.rowPrice}>
                        {activity.price > 0 ? `${activity.price} BYN` : t("planner.freeActivity")}
                  </span>
                  {activeTrip && (
                    <button
                      type="button"
                      className={cn(styles.voteBtn, hasVoted(activity.id) && styles.voted)}
                      onClick={(e) => handleVote(e, activity.id)}
                      aria-label={hasVoted(activity.id) ? t("planner.unvote") : t("planner.vote")}
                      title={hasVoted(activity.id) ? t("planner.unvote") : t("planner.vote")}
                    >
                      <ThumbsUp size={11} />
                      <span>{getVotes(activity.id)}</span>
                    </button>
                  )}
                  <div className={styles.rowCheck}>
                    <Check />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </>
        )}
        {totalPages > 1 && (
          <div className={styles.pagination}>
            <button
              type="button"
              className={styles.pageBtn}
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label={t("planner.prevPage", "Предыдущая")}
            >
              <ChevronLeft size={16} />
            </button>
            <span className={styles.pageInfo}>
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              className={styles.pageBtn}
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label={t("planner.nextPage", "Следующая")}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </main>

      {/* Place Details Modal */}
      <PlaceDetailsModal
        isOpen={detailsActivity !== null}
        onClose={() => setDetailsActivity(null)}
        activity={detailsActivity}
        onViewOnMap={() => {
          showToast.success(t("planner.openMap"));
        }}
      />
    </div>
  );
}
