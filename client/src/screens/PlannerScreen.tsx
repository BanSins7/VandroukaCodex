"use client";

import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  Search,
  Grid3x3,
  List as ListIcon,
  Star,
  Check,
  Lock,
  ArrowUpDown,
  MapPin,
  Clock,
  ThumbsUp,
  Calendar,
  X as XIcon,
  Route,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Badge, Loader } from "../components/ui";
import { ExportMenu } from "../components/ExportMenu";
import { PlaceDetailsModal } from "../components/PlaceDetailsModal";
import { useActivitiesStore } from "../store/activitiesStore";
import { useAuthStore } from "../store/authStore";
import { useRouteStore } from "../store/routeStore";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { useTripsStore, TripMember } from "../store/tripsStore";
import { getFeatureAccess } from "../types/subscription";
import type { Activity } from "../types";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import styles from "./PlannerScreen.module.scss";

const ItineraryScreen = lazy(() =>
  import("./ItineraryScreen").then((m) => ({ default: m.ItineraryScreen }))
);

type ViewMode = "grid" | "list";
type Category = "all" | "culture" | "food" | "nature" | "entertainment" | "other";
type SortKey = "default" | "price-asc" | "price-desc" | "rating-desc" | "name-asc" | "votes-desc";
type Tab = "activities" | "itinerary";

const CATEGORIES: Category[] = ["all", "culture", "food", "nature", "entertainment", "other"];
const SORT_KEYS: SortKey[] = ["default", "price-asc", "price-desc", "rating-desc", "name-asc", "votes-desc"];

export function PlannerScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { tier, loadTripAccess } = useSubscriptionStore();
  const { selectedActivities, addActivity, removeActivity } = useRouteStore();
  const activeTrip = useTripsStore((s) =>
    s.activeTrip ? s.trips.find((trip) => trip.id === s.activeTrip) ?? null : null
  );
  const activeTripBilling = useSubscriptionStore((state) =>
    activeTrip ? state.tripAccess[activeTrip.id] : undefined
  );
  const features = getFeatureAccess(activeTripBilling?.tier ?? tier);
  const { voteActivity, unvoteActivity, setMemberActivitySelection } = useTripsStore(
    useShallow((s) => ({
      voteActivity: s.voteActivity,
      unvoteActivity: s.unvoteActivity,
      setMemberActivitySelection: s.setMemberActivitySelection,
    }))
  );
  const { user } = useAuthStore();
  const { activities: allActivities, fetch: fetchActivities } = useActivitiesStore();

  const [tab, setTab] = useState<Tab>("activities");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<Category>("all");
  const [selectedCity, setSelectedCity] = useState("all");
  const [maxPrice, setMaxPrice] = useState(500);
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [detailsActivity, setDetailsActivity] = useState<Activity | null>(null);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  useEffect(() => {
    if (!activeTrip?.id) return;
    void loadTripAccess(activeTrip.id).catch(() => undefined);
  }, [activeTrip?.id, loadTripAccess]);

  const availableCities = useMemo(
    () => [...new Set(allActivities.map((activity) => activity.city).filter(Boolean))] as string[],
    [allActivities]
  );

  const getCategoryLabel = (category: string) => {
    if (category === "all") return t("planner.all");
    if (CATEGORIES.includes(category as Category)) return t(`planner.${category}`);
    return t(`catalog.categories.${category}`, { defaultValue: category });
  };

  const getMemberSelections = (activityId: string): TripMember[] => {
    if (!activeTrip?.route?.memberSelections) return [];
    return Object.entries(activeTrip.route.memberSelections)
      .filter(([, ids]) => ids.includes(activityId))
      .map(([userId]) => activeTrip.members.find((member) => member.id === userId))
      .filter((member): member is TripMember => member !== undefined);
  };

  const getVotes = (activityId: string) => activeTrip?.activityVotes?.[activityId]?.length ?? 0;
  const hasVoted = (activityId: string) =>
    user ? activeTrip?.activityVotes?.[activityId]?.includes(user.id) ?? false : false;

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

  const filteredActivities = useMemo(() => {
    let list = allActivities.filter((activity) => {
      const query = searchQuery.toLowerCase();
      const matchesSearch =
        query === "" ||
        activity.name.toLowerCase().includes(query) ||
        activity.description.toLowerCase().includes(query) ||
        (activity.city ?? "").toLowerCase().includes(query);
      const matchesCategory = selectedCategory === "all" || activity.category === selectedCategory;
      const matchesCity = selectedCity === "all" || (activity.city ?? "") === selectedCity;
      const matchesPrice = activity.price <= maxPrice;
      return matchesSearch && matchesCategory && matchesCity && matchesPrice;
    });

    switch (sortKey) {
      case "price-asc":
        list = [...list].sort((a, b) => a.price - b.price);
        break;
      case "price-desc":
        list = [...list].sort((a, b) => b.price - a.price);
        break;
      case "rating-desc":
        list = [...list].sort((a, b) => b.rating - a.rating);
        break;
      case "name-asc":
        list = [...list].sort((a, b) => a.name.localeCompare(b.name, i18n.language));
        break;
      case "votes-desc":
        list = [...list].sort((a, b) => getVotes(b.id) - getVotes(a.id));
        break;
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allActivities, searchQuery, selectedCategory, selectedCity, maxPrice, sortKey, activeTrip?.activityVotes, i18n.language]);

  const totalBudget = useMemo(
    () =>
      selectedActivities.reduce((sum, id) => {
        const activity = allActivities.find((item) => item.id === id);
        return sum + (activity?.price ?? 0);
      }, 0),
    [selectedActivities, allActivities]
  );

  const handleToggleActivity = (activityId: string) => {
    const isSelected = selectedActivities.includes(activityId);
    if (isSelected) {
      removeActivity(activityId);
      if (activeTrip && user) setMemberActivitySelection(activeTrip.id, user.id, activityId, false);
      showToast.success(t("plannerExtra.removedFromRoute"));
      return;
    }

    const maxPoints = features.maxRoutePoints;
    if (maxPoints !== null && selectedActivities.length >= maxPoints) {
      showToast.error(t("plannerExtra.limitReached", { max: maxPoints }));
      return;
    }
    const activity = allActivities.find((item) => item.id === activityId);
    if (activity) addActivity(activity);
    if (activeTrip && user) setMemberActivitySelection(activeTrip.id, user.id, activityId, true);
    showToast.success(t("plannerExtra.addedToRoute"));
  };

  const openActivityOnMap = (activity: Activity) => {
    const [lat, lng] = activity.coordinates ?? [0, 0];
    if (lat && lng) {
      router.push(`/dashboard/map?lat=${lat}&lng=${lng}&name=${encodeURIComponent(activity.name)}`);
    }
  };

  const maxPoints = features.maxRoutePoints;
  const limitReached = maxPoints !== null && selectedActivities.length >= maxPoints;

  return (
    <div className={styles.screen}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarSection}>
          <div className={styles.searchBox}>
            <Search />
            <input
              type="text"
              placeholder={t("planner.searchPlaces")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.sidebarSection}>
          <h3>{t("planner.city")}</h3>
          <div className={styles.citySelect}>
            <select value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)} aria-label={t("planner.cityFilter")}>
              <option value="all">{t("planner.allCities")}</option>
              {availableCities.map((city) => <option key={city} value={city}>{city}</option>)}
            </select>
          </div>
        </div>

        <div className={styles.sidebarSection}>
          <h3>{t("planner.categories")}</h3>
          <div className={styles.filterGroup}>
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className={cn(styles.filterBtn, selectedCategory === category && styles.active)}
                onClick={() => setSelectedCategory(category)}
              >
                {getCategoryLabel(category)}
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
              <button type="button" className={styles.upgradeBtn} onClick={() => router.push("/dashboard/settings")}>
                <Lock />
                {t("planner.upgradeForMore")}
              </button>
            )}
          </div>
        )}

        <div className={styles.summaryCard}>
          <div className={styles.summaryLabel}>{t("planner.totalBudget")}</div>
          <div className={styles.summaryValue}>{totalBudget} BYN</div>
        </div>

        {selectedActivities.length > 0 && (
          <div className={styles.routePanel}>
            <h3>
              <Route size={12} />
              {t("planner.route")} <span>({selectedActivities.length})</span>
            </h3>
            <div className={styles.routeList}>
              {selectedActivities.map((id, idx) => {
                const activity = allActivities.find((item) => item.id === id);
                if (!activity) return null;
                return (
                  <div key={id} className={styles.routeItem}>
                    <span className={styles.routeNum}>{idx + 1}</span>
                    <span className={styles.routeItemName} title={activity.name}>{activity.name}</span>
                    <button
                      type="button"
                      className={styles.routeItemRemove}
                      onClick={() => {
                        removeActivity(id);
                        showToast.success(t("plannerExtra.removedFromRoute"));
                      }}
                      aria-label={`${t("planner.removeFromRoute")} ${activity.name}`}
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

      <main className={styles.main}>
        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "activities"}
            className={cn(styles.tab, tab === "activities" && styles.tabActive)}
            onClick={() => setTab("activities")}
          >
            <Search size={14} /> {t("planner.activities")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "itinerary"}
            className={cn(styles.tab, tab === "itinerary" && styles.tabActive)}
            onClick={() => setTab("itinerary")}
          >
            <Calendar size={14} /> {t("itineraryExtra.title")}
          </button>
        </div>

        {tab === "itinerary" ? (
          <Suspense fallback={<Loader className={styles.emptyState} ariaLabel={t("common.loading")} />}>
            <ItineraryScreen activities={allActivities} />
          </Suspense>
        ) : (
          <>
            <div className={styles.toolbar}>
              <div className={styles.toolbarLeft}>
                <span>{t("planner.activityCountSelected", { count: filteredActivities.length, selected: selectedActivities.length })}</span>
              </div>
              <div className={styles.toolbarRight}>
                {selectedActivities.length > 0 && (
                  <ExportMenu
                    activities={selectedActivities
                      .map((id) => {
                        const activity = allActivities.find((item) => item.id === id);
                        if (!activity) return null;
                        return {
                          name: activity.name,
                          category: activity.category,
                          price: activity.price,
                          duration: activity.duration,
                          city: activity.city,
                        };
                      })
                      .filter(Boolean) as any[]}
                    tripId={activeTrip?.id}
                    tripName={activeTrip?.name}
                    totalBudget={totalBudget}
                  />
                )}
                <div className={styles.sortWrap}>
                  <ArrowUpDown size={13} className={styles.sortIcon} />
                  <select className={styles.sortSelect} value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} aria-label={t("planner.sort")}>
                    {SORT_KEYS.map((key) => <option key={key} value={key}>{t(`plannerSort.${key}`)}</option>)}
                  </select>
                </div>
                <div className={styles.viewToggle}>
                  <button type="button" className={cn(styles.viewBtn, viewMode === "grid" && styles.active)} onClick={() => setViewMode("grid")} aria-label={t("planner.gridView")}>
                    <Grid3x3 />
                  </button>
                  <button type="button" className={cn(styles.viewBtn, viewMode === "list" && styles.active)} onClick={() => setViewMode("list")} aria-label={t("planner.listView")}>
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
                {filteredActivities.map((activity) => {
                  const isSelected = selectedActivities.includes(activity.id);
                  const priceLabel = activity.price > 0 ? `${activity.price} BYN` : t("pricing.free");
                  const voteLabel = hasVoted(activity.id) ? t("planner.removeVote") : t("planner.vote");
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
                      <div className={styles.cardImage}>
                        {activity.image ? (
                          <img src={activity.image} alt={activity.name} loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                        ) : (
                          <div className={styles.imagePlaceholder}><MapPin size={28} /></div>
                        )}
                        <span className={styles.cardBadge}>{getCategoryLabel(activity.category)}</span>
                        <button
                          type="button"
                          className={cn(styles.selectBtn, isSelected && styles.selected)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleActivity(activity.id);
                          }}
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
                          <span className={styles.cardPrice}>{priceLabel}</span>
                          <div className={styles.cardActions}>
                            {activity.duration && (
                              <Badge tone="neutral" size="sm">
                                <Clock size={10} /> {activity.duration}
                              </Badge>
                            )}
                            {activeTrip && (
                              <button type="button" className={cn(styles.voteBtn, hasVoted(activity.id) && styles.voted)} onClick={(e) => handleVote(e, activity.id)} aria-label={voteLabel} title={voteLabel}>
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
                              {selectors.slice(0, 4).map((member) => (
                                <img
                                  key={member.id}
                                  src={member.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${member.email}`}
                                  alt={member.name}
                                  title={t("planner.selectedBy", { name: member.name })}
                                  className={styles.memberAvatar}
                                />
                              ))}
                              {selectors.length > 4 && (
                                <span className={styles.memberMore} title={t("planner.memberMore", { count: selectors.length - 4 })}>
                                  +{selectors.length - 4}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {(isSelected || activeTrip) && (
                          <button
                            type="button"
                            className={cn(styles.cardActionBtn, isSelected && styles.cardActionBtnSelected)}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isSelected) openActivityOnMap(activity);
                              else handleToggleActivity(activity.id);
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
                {filteredActivities.map((activity) => {
                  const isSelected = selectedActivities.includes(activity.id);
                  const priceLabel = activity.price > 0 ? `${activity.price} BYN` : t("pricing.free");
                  const voteLabel = hasVoted(activity.id) ? t("planner.removeVote") : t("planner.vote");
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
                        {activity.image ? (
                          <img src={activity.image} alt={activity.name} loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                        ) : (
                          <div className={styles.imagePlaceholder}><MapPin size={16} /></div>
                        )}
                      </div>
                      <div className={styles.rowBody}>
                        <div className={styles.rowTitle}>{activity.name}</div>
                        <div className={styles.rowMeta}>
                          <Badge tone="neutral" size="sm">{getCategoryLabel(activity.category)}</Badge>
                          {activity.city && (
                            <span className={styles.rowCity}>
                              <MapPin size={10} /> {activity.city}
                            </span>
                          )}
                          <span><Star size={10} /> {activity.rating}</span>
                          {activity.duration && <span><Clock size={10} /> {activity.duration}</span>}
                        </div>
                      </div>
                      <span className={styles.rowPrice}>{priceLabel}</span>
                      {activeTrip && (
                        <button type="button" className={cn(styles.voteBtn, hasVoted(activity.id) && styles.voted)} onClick={(e) => handleVote(e, activity.id)} aria-label={voteLabel} title={voteLabel}>
                          <ThumbsUp size={11} />
                          <span>{getVotes(activity.id)}</span>
                        </button>
                      )}
                      <div className={styles.rowCheck}><Check /></div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      <PlaceDetailsModal
        isOpen={detailsActivity !== null}
        onClose={() => setDetailsActivity(null)}
        activity={detailsActivity}
        onViewOnMap={(coords) => {
          const [lat, lng] = coords;
          if (detailsActivity && lat && lng) {
            router.push(`/dashboard/map?lat=${lat}&lng=${lng}&name=${encodeURIComponent(detailsActivity.name)}`);
          }
          showToast.success(t("plannerExtra.openingMap"));
        }}
      />
    </div>
  );
}
