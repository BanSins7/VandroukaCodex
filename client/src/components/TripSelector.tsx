"use client";

import { useState } from "react";
import { Plus, MapPin, Calendar, Users, Trash2, Edit2, Check, Loader2, AlertTriangle, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useTripsStore, Trip } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { getListedTrips } from "@/lib/tripList";
import { Button } from "./ui/Button";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/utils";
import { showToast } from "../lib/toast";
import styles from "./TripSelector.module.scss";

interface TripSelectorProps {
  onTripChange?: (tripId: string) => void;
  onNewTrip?: (tripId: string) => void;
}

export function TripSelector({ onTripChange, onNewTrip }: TripSelectorProps) {
  const { t } = useTranslation();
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
  // Inline delete confirmation — хранит ID поездки ожидающей подтверждения
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreateTrip = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const tripId = await createTrip("Новое путешествие");
      onTripChange?.(tripId);
      onNewTrip?.(tripId);
      showToast.success(t("componentExtra.tripCreated"));
    } finally {
      setCreating(false);
    }
  };

  const handleSelectTrip = (tripId: string) => {
    if (confirmDeleteId) return; // не переключаем пока открыто подтверждение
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
    const date = new Date(dateString);
    return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>Мои путешествия</h2>
        {listedTrips.length > 0 && (
          <Button
            size="sm"
            leftIcon={creating ? <Loader2 size={14} className={styles.spin} /> : <Plus size={14} />}
            onClick={handleCreateTrip}
            disabled={creating}
          >
            Создать
          </Button>
        )}
      </div>

      {listedTrips.length === 0 ? (
        <div className={styles.emptyState}>
          <MapPin size={48} className={styles.emptyIcon} />
          <h3>Нет путешествий</h3>
          <p>Создайте первое путешествие — AI-гид поможет спланировать маршрут</p>
          <Button leftIcon={<Plus size={16} />} onClick={handleCreateTrip} disabled={creating}>
            Создать путешествие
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
              {/* ── Inline delete confirmation ── */}
              <AnimatePresence>
                {confirmDeleteId === trip.id && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className={styles.deleteConfirm}
                    onClick={e => e.stopPropagation()}
                  >
                    <AlertTriangle size={16} className={styles.deleteIcon} />
                    <span>Удалить «{trip.name}»?</span>
                    <div className={styles.deleteActions}>
                      <button
                        type="button"
                        className={styles.deleteConfirmBtn}
                        onClick={e => handleConfirmDelete(trip.id, e)}
                        aria-label="Подтвердить удаление"
                      >
                        Удалить
                      </button>
                      <button
                        type="button"
                        className={styles.deleteCancelBtn}
                        onClick={handleCancelDelete}
                        aria-label="Отмена"
                        title="Отмена"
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
                      onChange={e => setEditName(e.target.value)}
                      onClick={e => e.stopPropagation()}
                      onKeyDown={e => {
                        if (e.key === "Enter") handleSaveEdit(trip.id, e as any);
                        if (e.key === "Escape") setEditingTrip(null);
                      }}
                      autoFocus
                      aria-label="Название путешествия"
                      placeholder="Название путешествия"
                    />
                    <button type="button" onClick={e => handleSaveEdit(trip.id, e)} className={styles.iconBtn} aria-label="Сохранить" title="Сохранить">
                      <Check size={16} />
                    </button>
                  </div>
                ) : (
                  <h3>{trip.name}</h3>
                )}

                <div className={styles.tripActions}>
                  <button
                    onClick={e => handleStartEdit(trip, e)}
                    className={styles.iconBtn}
                    title="Редактировать"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    onClick={e => handleDeleteClick(trip.id, e)}
                    className={cn(styles.iconBtn, styles.danger)}
                    title="Удалить"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {trip.description && (
                <p className={styles.tripDescription}>{trip.description}</p>
              )}

              <div className={styles.tripMeta}>
                <div className={styles.metaItem}>
                  <Calendar size={14} />
                  <span>{formatDate(trip.createdAt)}</span>
                </div>
                <div className={styles.metaItem}>
                  <MapPin size={14} />
                  <span>{trip.routePoints.length} точек</span>
                </div>
                {trip.participantIds.length > 0 && (
                  <div className={styles.metaItem}>
                    <Users size={14} />
                    <span>{trip.participantIds.length} участников</span>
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

