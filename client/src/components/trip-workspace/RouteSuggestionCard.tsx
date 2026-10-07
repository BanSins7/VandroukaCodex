"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, X } from "lucide-react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { useTranslation } from "react-i18next";
import type { RouteNearbySuggestion } from "@/lib/routeNearbySuggestions";
import styles from "./RouteSuggestionCard.module.scss";

const EXIT_MS = 220;

interface RouteSuggestionCardProps {
  suggestion: RouteNearbySuggestion;
  busy?: boolean;
  onClose: () => void;
  onAdd: (suggestion: RouteNearbySuggestion) => void;
  onDismiss: (suggestion: RouteNearbySuggestion) => void;
}

export function RouteSuggestionCard({
  suggestion,
  busy = false,
  onClose,
  onAdd,
  onDismiss,
}: RouteSuggestionCardProps) {
  const map = useMap();
  const { t, i18n } = useTranslation();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [hasImage, setHasImage] = useState(Boolean(suggestion.image));
  const [position, setPosition] = useState(() => map.latLngToContainerPoint(suggestion.coordinates));

  const updatePosition = useCallback(() => {
    setPosition(map.latLngToContainerPoint(suggestion.coordinates));
  }, [map, suggestion.coordinates]);

  const requestClose = useCallback(() => {
    setVisible(false);
    if (closeTimerRef.current != null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(onClose, EXIT_MS);
  }, [onClose]);

  useEffect(() => {
    setHasImage(Boolean(suggestion.image));
    const frame = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(frame);
  }, [suggestion.id, suggestion.image]);

  useEffect(() => {
    updatePosition();
    map.on("move zoom resize", updatePosition);
    map.on("click", requestClose);
    return () => {
      map.off("move zoom resize", updatePosition);
      map.off("click", requestClose);
    };
  }, [map, requestClose, updatePosition]);

  useEffect(() => {
    const node = cardRef.current;
    if (node) {
      L.DomEvent.disableClickPropagation(node);
      L.DomEvent.disableScrollPropagation(node);
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (closeTimerRef.current != null) window.clearTimeout(closeTimerRef.current);
    };
  }, [requestClose]);

  const container = map.getContainer();
  return createPortal(
    <div
      ref={cardRef}
      className={`${styles.card} ${visible ? styles.cardVisible : styles.cardHidden}`}
      style={{ left: position.x, top: position.y }}
      role="dialog"
      aria-label={suggestion.name}
      aria-live="polite"
    >
      <button
        type="button"
        className={styles.close}
        onClick={requestClose}
        aria-label={t("common.close")}
      >
        <X size={15} aria-hidden />
      </button>

      {hasImage && suggestion.image ? (
        <img
          className={styles.image}
          src={suggestion.image}
          alt=""
          onError={() => setHasImage(false)}
        />
      ) : null}

      <div className={styles.body}>
        <div className={styles.kicker}>
          {t("tripWorkspace.route.nearbySuggestion.kicker")}
          <span aria-hidden>•</span>
          {t("tripWorkspace.route.nearbySuggestion.distance", {
            distance: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(suggestion.distanceKm),
          })}
        </div>
        <strong className={styles.title}>{suggestion.name}</strong>
        {suggestion.description?.trim() ? (
          <p className={styles.description}>{suggestion.description}</p>
        ) : null}
        <p className={styles.reason}>{t("tripWorkspace.route.nearbySuggestion.reason")}</p>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.add}
            disabled={busy}
            onClick={() => onAdd(suggestion)}
          >
            <Plus size={14} aria-hidden />
            {busy
              ? t("common.loading")
              : t("tripWorkspace.route.nearbySuggestion.add")}
          </button>
          <button
            type="button"
            className={styles.dismiss}
            disabled={busy}
            onClick={() => onDismiss(suggestion)}
          >
            <Trash2 size={14} aria-hidden />
            {t("tripWorkspace.route.nearbySuggestion.dismiss")}
          </button>
        </div>
      </div>
      <span className={styles.arrow} aria-hidden />
    </div>,
    container,
  );
}
