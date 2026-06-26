"use client";

import { motion, AnimatePresence } from "motion/react";
import {
  X, MapPin, Clock, Star, Route,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import type { Activity } from "../types";
import { showToast } from "../lib/toast";
import { useRouteStore } from "../store/routeStore";
import { cn } from "../lib/utils";
import styles from "./PlaceDetailsModal.module.scss";

interface PlaceDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activity: Activity | null;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
  onViewOnMap?: (coordinates: [number, number]) => void;
  mapUrl?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  culture: "Культура",
  food: "Еда",
  nature: "Природа",
  entertainment: "Развлечения",
  other: "Прочее",
  castle: "Замок",
  palace: "Дворец",
  church: "Церковь",
  museum: "Музей",
  fortress: "Крепость",
  estate: "Усадьба",
  industrial: "Индустрия",
};

export function PlaceDetailsModal({
  isOpen,
  onClose,
  activity,
  isSelected,
  onToggleSelect,
  onViewOnMap,
  mapUrl = "/dashboard/map",
}: PlaceDetailsModalProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { selectedActivities, addActivity, removeActivity } = useRouteStore();

  if (!activity) return null;

  const selected = isSelected ?? selectedActivities.includes(activity.id);
  const categoryLabel = CATEGORY_LABELS[activity.category] ?? activity.category;

  const handleToggle = () => {
    if (onToggleSelect) {
      onToggleSelect(activity.id);
    } else {
      if (selected) {
        removeActivity(activity.id);
        showToast.success(t("plannerExtra.removedFromRoute"));
      } else {
        addActivity(activity);
        showToast.success(t("plannerExtra.addedToRoute"));
      }
    }
  };

  const handleViewOnMap = () => {
    if (onViewOnMap) {
      onViewOnMap(activity.coordinates);
    } else {
      // Navigate to map page with coordinates as query params
      const [lat, lng] = activity.coordinates;
      router.push(`${mapUrl}?lat=${lat}&lng=${lng}&name=${encodeURIComponent(activity.name)}`);
    }
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={styles.overlay}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="Закрыть"
            >
              <X size={20} />
            </button>

            {/* Image */}
            <div className={styles.imageWrap}>
              {activity.image ? (
                <img
                  src={activity.image}
                  alt={activity.name}
                  loading="lazy"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = "none";
                    (e.target as HTMLImageElement).parentElement!.querySelector(
                      ".placeholder-fallback"
                    )?.classList.remove("placeholder-fallback");
                  }}
                />
              ) : (
                <div className={styles.imagePlaceholder}>
                  🏰
                </div>
              )}
              <span className={styles.categoryBadge}>{categoryLabel}</span>
            </div>

            {/* Body */}
            <div className={styles.body}>
              <h2 className={styles.title}>{activity.name}</h2>

              <div className={styles.meta}>
                {activity.city && (
                  <span className={styles.metaItem}>
                    <MapPin size={12} /> {activity.city}
                  </span>
                )}
                {activity.duration && (
                  <span className={styles.metaItem}>
                    <Clock size={12} /> {activity.duration}
                  </span>
                )}
                <span className={styles.metaItem}>
                  <Star size={12} /> {activity.rating}
                </span>
                {activity.price > 0 ? (
                  <span className={styles.metaItem}>{activity.price} BYN</span>
                ) : (
                  <span className={styles.metaItem}>{t("planner.freeActivity", "Бесплатно")}</span>
                )}
              </div>

              {activity.description && (
                <p className={styles.description}>{activity.description}</p>
              )}

              {/* Details grid */}
              <div className={styles.details}>
                {activity.city && (
                  <div className={styles.detailItem}>
                    <span>{t("placeModal.city")}</span>
                    <span>{activity.city}</span>
                  </div>
                )}
                {activity.region && (
                  <div className={styles.detailItem}>
                    <span>{t("placeModal.region")}</span>
                    <span>{activity.region}</span>
                  </div>
                )}
                {activity.duration && (
                  <div className={styles.detailItem}>
                    <span>{t("placeModal.time")}</span>
                    <span>{activity.duration}</span>
                  </div>
                )}
                <div className={styles.detailItem}>
                  <span>{t("placeModal.cost")}</span>
                  <span>{activity.price > 0 ? `${activity.price} BYN` : t("planner.freeActivity")}</span>
                </div>
                <div className={styles.detailItem}>
                  <span>{t("placeModal.rating")}</span>
                  <span>★ {activity.rating}</span>
                </div>
                <div className={styles.detailItem}>
                  <span>{t("placeModal.category")}</span>
                  <span>{categoryLabel}</span>
                </div>
              </div>

              {/* Actions */}
              <div className={styles.actions}>
                <button
                  type="button"
                  className={cn(styles.addBtn, selected ? styles.success : styles.primary)}
                  onClick={handleToggle}
                >
                  <Route size={14} />
                  {selected
                    ? t("planner.removeFromRoute", "Удалить из маршрута")
                    : t("planner.addToRoute", "Добавить в маршрут")}
                </button>
                <button
                  type="button"
                  className={cn(styles.addBtn, styles.outline)}
                  onClick={handleViewOnMap}
                >
                  <MapPin size={14} />
                  {t("planner.viewOnMap", "На карте")}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
