"use client";

import { useMemo, useState } from "react";
import { Calendar, MapPin, Plus, Receipt, Trash2, Users, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar, AvatarGroup } from "@/components/ui";
import { useTripsStore } from "@/store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { getListedTrips } from "@/lib/tripList";
import { useAuthStore } from "@/store/authStore";
import { showToast } from "@/lib/toast";
import { getLastChatPreview, getTripProgress } from "@/lib/groupTripProgress";
import { cn } from "@/lib/utils";
import { toDateInputValue } from "@/lib/dateUtils";
import styles from "./GroupTripList.module.scss";

interface GroupTripListProps {
  onSelectTrip?: (tripId: string) => void;
  compact?: boolean;
}

function dateKeyToUtcMs(value: string): number | null {
  const key = toDateInputValue(value);
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function isTripDateActive(endDate?: string): boolean {
  if (!endDate) return true;
  const endKey = toDateInputValue(endDate);
  const todayKey = toDateInputValue(new Date());
  return !endKey || endKey >= todayKey;
}

function daysUntilDate(endDate?: string): number | null {
  if (!endDate) return null;
  const end = dateKeyToUtcMs(endDate);
  const today = dateKeyToUtcMs(toDateInputValue(new Date()));
  if (end == null || today == null) return null;
  return Math.ceil((end - today) / 86_400_000);
}

export function GroupTripList({ onSelectTrip, compact = false }: GroupTripListProps) {
  const { t } = useTranslation();
  const { trips, activeTrip, setActiveTrip, createTrip, deleteTrip } = useTripsStore(
    useShallow((s) => ({
      trips: s.trips,
      activeTrip: s.activeTrip,
      setActiveTrip: s.setActiveTrip,
      createTrip: s.createTrip,
      deleteTrip: s.deleteTrip,
    }))
  );
  const listedTrips = useMemo(() => getListedTrips(trips), [trips]);
  const { user } = useAuthStore();
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Сортируем: сначала активные (с датами в будущем или текущие), потом завершенные
  const sortedTrips = useMemo(() => {
    const tripsWithStatus = listedTrips.map(trip => {
      const isActive = isTripDateActive(trip.endDate);
      const lastActivity = trip.groupMessages?.at(-1)?.timestamp ?? trip.updatedAt ?? "";
      return { trip, isActive, lastActivity };
    });

    return tripsWithStatus.sort((a, b) => {
      // Сначала активные
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      // Потом по последней активности
      return String(b.lastActivity).localeCompare(String(a.lastActivity));
    }).map(({ trip }) => trip);
  }, [listedTrips]);

  // Разделяем на активные и завершенные
  const { activeTrips, pastTrips } = useMemo(() => {
    const active: typeof sortedTrips = [];
    const past: typeof sortedTrips = [];

    sortedTrips.forEach(trip => {
      if (isTripDateActive(trip.endDate)) {
        active.push(trip);
      } else {
        past.push(trip);
      }
    });

    return { activeTrips: active, pastTrips: past };
  }, [sortedTrips]);

  const handleSelect = (id: string) => {
    setActiveTrip(id);
    onSelectTrip?.(id);
  };

  const handleCreate = async () => {
    if (creating) return;
    const currentTrip = trips.find((tr) => tr.id === activeTrip);
    if (currentTrip && currentTrip.routePoints.length === 0 && currentTrip.aiMessages.length <= 1) {
      showToast.info(t("componentExtra.describeTrip"));
      return;
    }
    setCreating(true);
    try {
      const id = await createTrip(t("groupsMessenger.newGroup"));
      setActiveTrip(id);
      onSelectTrip?.(id);
      showToast.success(t("groupsMessenger.groupCreated"));
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!confirmDeleteId) return;
    await deleteTrip(confirmDeleteId).catch(console.error);
    showToast.success(t("trips.deleted"));
    setConfirmDeleteId(null);
  };

  return (
    <aside className={cn(styles.sidebar, compact && styles.compact)} aria-label={t("groupsMessenger.tripList")}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <Users size={16} />
          {compact ? t("groupsMessenger.trips") : t("groupsMessenger.groups")}
        </h2>
        <button
          type="button"
          className={styles.newBtn}
          onClick={handleCreate}
          disabled={creating}
          title={t("groupsMessenger.newGroup")}
        >
          <Plus size={16} />
        </button>
      </div>

      {confirmDeleteId ? (
        <div className={styles.confirmBox}>
          <p>{t("trips.deleteConfirm")}</p>
          <div className={styles.confirmActions}>
            <button type="button" onClick={() => setConfirmDeleteId(null)}>
              {t("common.cancel")}
            </button>
            <button type="button" className={styles.confirmOk} onClick={confirmDelete}>
              {t("common.delete")}
            </button>
          </div>
        </div>
      ) : sortedTrips.length === 0 ? (
        <div className={styles.empty}>
          <p>{t("groupsMessenger.noGroups")}</p>
          <button type="button" className={styles.emptyCreate} onClick={handleCreate} disabled={creating}>
            {t("groupsMessenger.createFirst")}
          </button>
        </div>
      ) : (
        <>
          {/* Активные поездки */}
          {activeTrips.length > 0 && (
            <div className={styles.section}>
              {!compact && <div className={styles.sectionLabel}>{t("groupsMessenger.activeTrips")}</div>}
              <ul className={styles.list} role="listbox">
                {activeTrips.map((trip) => {
                  const memberCount = trip.members?.length ?? 0;
                  const isActive = trip.id === activeTrip;
                  const preview = getLastChatPreview(trip);
                  const progress = getTripProgress(trip);
                  const avatars = [
                    { id: user?.id ?? "me", name: user?.name ?? "", avatar: user?.avatar },
                    ...(trip.members ?? []).filter((m) => m.id !== user?.id).slice(0, 2),
                  ];
                  const pointCount = trip.route?.points?.length ?? trip.routePoints?.length ?? 0;
                  const estimate = trip.route?.budget?.total ?? trip.totalBudget ?? 0;
                  const daysLeft = daysUntilDate(trip.endDate);

                  return (
                    <li key={trip.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={cn(styles.item, isActive && styles.active)}
                        onClick={() => handleSelect(trip.id)}
                      >
                        <div className={styles.itemAvatar}>
                          <AvatarGroup max={2}>
                            {avatars.map((m) => (
                              <Avatar key={m.id} src={m.avatar} name={m.name} size="sm" />
                            ))}
                          </AvatarGroup>
                        </div>
                        <div className={styles.itemMain}>
                          <div className={styles.itemTop}>
                            <span className={styles.itemName}>{trip.name}</span>
                            {progress.percent > 0 && progress.percent < 100 && (
                              <span className={cn(styles.progressBadge, progress.percent >= 80 && styles.nearlyDone)}>
                                {progress.percent}%
                              </span>
                            )}
                          </div>
                          <div className={styles.itemMeta}>
                            {daysLeft !== null && daysLeft > 0 && daysLeft <= 7 && (
                              <span className={cn(styles.metaBadge, daysLeft <= 3 && styles.urgent)}>
                                <Calendar size={10} />
                                {daysLeft} {daysLeft === 1 ? t("common.day") : t("common.days")}
                              </span>
                            )}
                            {estimate > 0 && (
                              <span className={styles.metaBadge}>
                                <Receipt size={10} />
                                {estimate} BYN
                              </span>
                            )}
                            {pointCount > 0 && (
                              <span className={styles.metaBadge}>
                                <MapPin size={10} />
                                {pointCount}
                              </span>
                            )}
                          </div>
                          <span className={styles.itemPreview}>
                            {preview ??
                              (memberCount > 0
                                ? t("groupsMessenger.memberCount", { count: memberCount + 1 })
                                : t("groupsMessenger.soloTrip"))}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className={styles.deleteBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(trip.id);
                        }}
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Завершенные поездки */}
          {pastTrips.length > 0 && (
            <div className={styles.section}>
              {!compact && <div className={styles.sectionLabel}>{t("groupsMessenger.pastTrips")}</div>}
              <ul className={cn(styles.list, styles.pastList)} role="listbox">
                {pastTrips.map((trip) => {
                  const memberCount = trip.members?.length ?? 0;
                  const isActive = trip.id === activeTrip;
                  const preview = getLastChatPreview(trip);
                  const progress = getTripProgress(trip);
                  const avatars = [
                    { id: user?.id ?? "me", name: user?.name ?? "", avatar: user?.avatar },
                    ...(trip.members ?? []).filter((m) => m.id !== user?.id).slice(0, 2),
                  ];

                  return (
                    <li key={trip.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={cn(styles.item, isActive && styles.active, styles.pastItem)}
                        onClick={() => handleSelect(trip.id)}
                      >
                        <div className={styles.itemAvatar}>
                          <AvatarGroup max={2}>
                            {avatars.map((m) => (
                              <Avatar key={m.id} src={m.avatar} name={m.name} size="sm" />
                            ))}
                          </AvatarGroup>
                        </div>
                        <div className={styles.itemMain}>
                          <div className={styles.itemTop}>
                            <span className={styles.itemName}>{trip.name}</span>
                            {progress.percent === 100 && (
                              <span className={cn(styles.progressBadge, styles.completed)}>✓</span>
                            )}
                          </div>
                          <span className={styles.itemPreview}>
                            {preview ?? t("groupsMessenger.pastTrip")}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className={styles.deleteBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(trip.id);
                        }}
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
