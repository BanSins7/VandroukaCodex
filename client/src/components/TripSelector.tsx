"use client";

import { useState } from "react";
import { Plus, MapPin, Calendar, Users, Trash2, Edit2, Check, Loader2, AlertTriangle, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { getListedTrips } from "@/lib/tripList";
import { toDateInputValue } from "@/lib/dateUtils";
import { Button } from "./ui/Button";
import { cn } from "../lib/utils";
import { showToast } from "../lib/toast";
import { useTripsStore, Trip } from "../store/tripsStore";
import styles from "./TripSelector.module.scss";

interface TripSelectorProps {
  onTripChange?: (tripId: string) => void;
  onNewTrip?: (tripId: string) => void;
}

export function TripSelector({ onTripChange, onNewTrip }: TripSelectorProps) {
  const { t, i18n } = useTranslation();
  const { trips, activeTrip, setActiveTrip, createTrip, deleteTrip, updateTrip } = useTripsStore(
    useShallow((s) => ({
      trips: s.trips,
      activeTrip: s.activeTrip,
      setActiveTrip: s.setActiveTrip,
      createTrip: s.createTrip,
      deleteTrip: s.deleteTrip,
      updateTrip: s.updateTrip,
    }))
  );
  const listedTrips = getListedTrips(trips);
  const [editingTrip, setEditingTrip] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreateTrip = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const tripId = await createTrip(t("trips.newTrip"));
      onTripChange?.(tripId);
      onNewTrip?.(tripId);
      showToast.success(t("componentExtra.tripCreated"));
    } finally {
      setCreating(false);
    }
  };

  const handleSelectTrip = (tripId: string) => {
    if (confirmDeleteId) return;
    setActiveTrip(tripId);
    onTripChange?.(tripId);
  };

  const handleDeleteClick = (tripId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(tripId);
  };

  const handleConfirmDelete = (tripId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteTrip(tripId).catch(console.error);
    setConfirmDeleteId(null);
    showToast.success(t("componentExtra.tripDeleted"));
  };

  const handleCancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(null);
  };

  const handleStartEdit = (trip: Trip, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTrip(trip.id);
    setEditName(trip.name);
  };

  const handleSaveEdit = (tripId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (editName.trim()) {
      updateTrip(tripId, { name: editName });
      setEditingTrip(null);
      showToast.success(t("componentExtra.nameUpdated"));
    }
  };

  const formatDate = (dateString: string) => {
    const key = toDateInputValue(dateString);
    if (!key) return dateString;
    const [year, month, day] = key.split("-").map(Number);
    const date = new Date(year, month - 1, day, 12);
    return date.toLocaleDateString(i18n.language, { day: "numeric", month: "short", year: "numeric" });
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>{t("tripSelector.title")}</h2>
        {listedTrips.length > 0 && (
          <Button
            size="sm"
            leftIcon={creating ? <Loader2 size={14} className={styles.spin} /> : <Plus size={14} />}
            onClick={handleCreateTrip}
            disabled={creating}
          >
            {t("common.create")}
          </Button>
        )}
      </div>

      {listedTrips.length === 0 ? (
        <div className={styles.emptyState}>
          <MapPin size={48} className={styles.emptyIcon} />
          <h3>{t("tripSelector.emptyTitle")}</h3>
          <p>{t("tripSelector.emptyText")}</p>
          <Button leftIcon={<Plus size={16} />} onClick={handleCreateTrip} disabled={creating}>
            {t("tripSelector.createBtn")}
          </Button>
        </div>
      ) : (
        <div className={styles.tripsList}>
          {listedTrips.map((trip) => (
            <motion.div
              key={trip.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                styles.tripCard,
                activeTrip === trip.id && styles.active,
                confirmDeleteId === trip.id && styles.deleting
              )}
              onClick={() => handleSelectTrip(trip.id)}
            >
              <AnimatePresence>
                {confirmDeleteId === trip.id && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className={styles.deleteConfirm}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <AlertTriangle size={16} className={styles.deleteIcon} />
                    <span>{t("trips.deleteConfirm", { name: trip.name })}</span>
                    <div className={styles.deleteActions}>
                      <button
                        type="button"
                        className={styles.deleteConfirmBtn}
                        onClick={(e) => handleConfirmDelete(trip.id, e)}
                        aria-label={t("common.confirm")}
                      >
                        {t("common.delete")}
                      </button>
                      <button
                        type="button"
                        className={styles.deleteCancelBtn}
                        onClick={handleCancelDelete}
                        aria-label={t("common.cancel")}
                        title={t("common.cancel")}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className={styles.tripHeader}>
                {editingTrip === trip.id ? (
                  <div className={styles.editInput}>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveEdit(trip.id, e as any);
                        if (e.key === "Escape") setEditingTrip(null);
                      }}
                      autoFocus
                      aria-label={t("trips.name")}
                      placeholder={t("trips.name")}
                    />
                    <button
                      type="button"
                      onClick={(e) => handleSaveEdit(trip.id, e)}
                      className={styles.iconBtn}
                      aria-label={t("common.save")}
                      title={t("common.save")}
                    >
                      <Check size={16} />
                    </button>
                  </div>
                ) : (
                  <h3>{trip.name}</h3>
                )}

                <div className={styles.tripActions}>
                  <button
                    onClick={(e) => handleStartEdit(trip, e)}
                    className={styles.iconBtn}
                    title={t("common.edit")}
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    onClick={(e) => handleDeleteClick(trip.id, e)}
                    className={cn(styles.iconBtn, styles.danger)}
                    title={t("common.delete")}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {trip.description && <p className={styles.tripDescription}>{trip.description}</p>}

              <div className={styles.tripMeta}>
                <div className={styles.metaItem}>
                  <Calendar size={14} />
                  <span>{formatDate(trip.createdAt)}</span>
                </div>
                <div className={styles.metaItem}>
                  <MapPin size={14} />
                  <span>{t("planner.pointsCount", { count: trip.routePoints.length })}</span>
                </div>
                {trip.participantIds.length > 0 && (
                  <div className={styles.metaItem}>
                    <Users size={14} />
                    <span>{t("trips.participantCount", { count: trip.participantIds.length })}</span>
                  </div>
                )}
              </div>

              {trip.route && (
                <div className={styles.tripRoute}>
                  <span className={styles.routeBadge}>{trip.route.destination}</span>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
