"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plane, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTripsStore } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { getListedTrips } from "@/lib/tripList";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import styles from "./TripSwitcher.module.scss";

export function TripSwitcher() {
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
  const listedTrips = getListedTrips(trips);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const active = listedTrips.find((tr) => tr.id === activeTrip) ?? trips.find((tr) => tr.id === activeTrip) ?? null;
  const activeLabel = active?.name ?? t("trips.newTrip", "Новая поездка");

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const handleSelect = (id: string) => {
    setActiveTrip(id);
    setOpen(false);
  };

  const handleCreate = async () => {
    if (creating) return;
    // Не создаём новую поездку, если текущая пуста (нет маршрутных точек и только приветственное сообщение)
    const currentTrip = trips.find((t) => t.id === activeTrip);
    if (currentTrip && currentTrip.routePoints.length === 0 && currentTrip.aiMessages.length <= 1) {
      showToast.info(t("componentExtra.describeTrip"));
      setOpen(false);
      return;
    }
    setCreating(true);
    try {
      const id = await createTrip(t("trips.newTrip", "Новая поездка"));
      setActiveTrip(id);
      setOpen(false);
      showToast.success(t("trips.created", "Поездка создана — опишите её AI-гиду"));
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(id);
  };

  const confirmDelete = async () => {
    if (!confirmDeleteId) return;
    await deleteTrip(confirmDeleteId).catch(console.error);
    showToast.success(t("trips.deleted", "Поездка удалена"));
    setConfirmDeleteId(null);
  };

  return (
    <div ref={wrapperRef} className={styles.wrapper} data-tour-id="trip-switcher">
      <button
        type="button"
        className={cn(styles.trigger, open && styles.open)}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={activeLabel}
      >
        <Plane size={14} />
        <span className={styles.name}>{activeLabel}</span>
        <ChevronDown size={14} className={styles.chevron} />
      </button>

      <button
        type="button"
        className={styles.newBtn}
        onClick={handleCreate}
        disabled={creating}
        data-tour-id="trip-new"
        title={t("trips.newTrip", "Новая поездка")}
      >
        <Plus size={14} />
        <span className={styles.newLabel}>{t("trips.create", "Новая")}</span>
      </button>

      {open && (
        <div className={styles.popover} role="listbox">
          {confirmDeleteId ? (
            <div className={styles.confirmBox}>
              <p className={styles.confirmText}>{t("trips.deleteConfirm", "Удалить эту поездку?")}</p>
              <div className={styles.confirmActions}>
                <button type="button" className={styles.confirmCancel} onClick={() => setConfirmDeleteId(null)}>
                  {t("common.cancel")}
                </button>
                <button type="button" className={styles.confirmOk} onClick={confirmDelete}>
                  {t("common.delete")}
                </button>
              </div>
            </div>
          ) : listedTrips.length === 0 ? (
            <div className={styles.empty}>{t("trips.noTrips", "Нет поездок")}</div>
          ) : (
            <div className={styles.tripList} role="listbox">
              {listedTrips.map((trip) => (
                <div
                  key={trip.id}
                  className={cn(styles.tripItem, trip.id === activeTrip && styles.active)}
                  role="option"
                  aria-selected={trip.id === activeTrip}
                >
                  <button
                    type="button"
                    className={styles.tripSelect}
                    onClick={() => handleSelect(trip.id)}
                  >
                    <span className={styles.tripIcon}><Plane size={14} /></span>
                    <span className={styles.tripName}>{trip.name}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.tripDelete}
                    onClick={(e) => handleDelete(trip.id, e)}
                    aria-label={t("trips.delete", "Удалить")}
                    title={t("trips.delete", "Удалить")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
