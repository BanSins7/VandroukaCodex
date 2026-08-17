"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { useTranslation } from "react-i18next";
import type { RouteStop } from "@/types/tripRoute";
import styles from "./MapPointCard.module.scss";

const EXIT_MS = 260;

interface MapPointCardProps {
  stop: RouteStop;
  onClose: () => void;
  onMoreInfo?: () => void;
}

/** Custom marker-anchored card. It is projected into the Leaflet container,
 * so panning/zooming stays available and the card follows its marker. */
export function MapPointCard({ stop, onClose, onMoreInfo }: MapPointCardProps) {
  const map = useMap();
  const { t } = useTranslation();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [hasImage, setHasImage] = useState(Boolean(stop.image));
  const [position, setPosition] = useState(() =>
    map.latLngToContainerPoint(stop.coordinates),
  );

  const updatePosition = useCallback(() => {
    setPosition(map.latLngToContainerPoint(stop.coordinates));
  }, [map, stop.coordinates]);

  const requestClose = useCallback(() => {
    setVisible(false);
    if (closeTimerRef.current != null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(onClose, EXIT_MS);
  }, [onClose]);

  useEffect(() => {
    setHasImage(Boolean(stop.image));
    const frame = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(frame);
  }, [stop.id, stop.image]);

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
      className={`${styles.card} ${visible ? styles.cardVisible : styles.cardHidden} ${onMoreInfo ? styles.cardInteractive : ""}`}
      style={{ left: position.x, top: position.y }}
      role={onMoreInfo ? "button" : "dialog"}
      tabIndex={onMoreInfo ? 0 : undefined}
      aria-label={stop.name}
      aria-live="polite"
      onClick={(event) => {
        if (!onMoreInfo) return;
        if ((event.target as HTMLElement).closest("button")) return;
        onMoreInfo();
      }}
      onKeyDown={(event) => {
        if (!onMoreInfo || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onMoreInfo();
      }}
    >
      <button
        type="button"
        className={styles.close}
        onClick={requestClose}
        aria-label={t("common.close")}
      >
        <X size={15} aria-hidden />
      </button>
      {hasImage && stop.image ? (
        <img
          className={styles.image}
          src={stop.image}
          alt=""
          onError={() => setHasImage(false)}
        />
      ) : null}
      <div className={styles.body}>
        <strong className={styles.title}>{stop.name}</strong>
        {stop.description?.trim() ? (
          <p className={styles.description}>{stop.description}</p>
        ) : null}
        {onMoreInfo ? (
          <button type="button" className={styles.more} onClick={onMoreInfo}>
            {t("onboarding.openDetails")}
          </button>
        ) : null}
      </div>
      <span className={styles.arrow} aria-hidden />
    </div>,
    container,
  );
}
