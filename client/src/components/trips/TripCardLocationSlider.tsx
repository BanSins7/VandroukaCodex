"use client";

import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TripCardLocationSlide } from "@/lib/tripCardLocations";
import styles from "./TripCardLocationSlider.module.scss";

interface TripCardLocationSliderProps {
  locations: TripCardLocationSlide[];
  fallbackImage: string;
  autoAdvanceMs?: number;
}

function stopCardNavigation(event: MouseEvent) {
  event.stopPropagation();
}

export function TripCardLocationSlider({
  locations,
  fallbackImage,
  autoAdvanceMs = 4500,
}: TripCardLocationSliderProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const count = locations.length;

  useEffect(() => {
    setIndex(0);
  }, [locations]);

  useEffect(() => {
    if (count <= 1) return undefined;

    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, autoAdvanceMs);

    return () => window.clearInterval(timer);
  }, [autoAdvanceMs, count]);

  const goTo = useCallback(
    (nextIndex: number) => {
      if (count <= 0) return;
      setIndex(((nextIndex % count) + count) % count);
    },
    [count],
  );

  if (count === 0) {
    return (
      <div
        className={styles.slider}
        style={{ backgroundImage: `url("${fallbackImage}")` }}
        aria-hidden
      />
    );
  }

  if (count === 1) {
    const slide = locations[0]!;
    return (
      <div className={styles.slider}>
        <div
          className={styles.slide}
          style={{ backgroundImage: `url("${slide.image}")` }}
        >
          <div className={styles.slideOverlay} />
          <span className={styles.slideLabel}>{slide.name}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.slider}>
      <div
        className={styles.slides}
        style={{ transform: `translateX(-${index * 100}%)` }}
      >
        {locations.map((slide) => (
          <div
            key={slide.id}
            className={styles.slide}
            style={{ backgroundImage: `url("${slide.image}")` }}
          >
            <div className={styles.slideOverlay} />
            <span className={styles.slideLabel}>{slide.name}</span>
          </div>
        ))}
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={`${styles.navButton} ${styles.navPrev}`}
          aria-label={t("trips.tripCard.prevLocation")}
          onClick={(event) => {
            stopCardNavigation(event);
            goTo(index - 1);
          }}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          className={`${styles.navButton} ${styles.navNext}`}
          aria-label={t("trips.tripCard.nextLocation")}
          onClick={(event) => {
            stopCardNavigation(event);
            goTo(index + 1);
          }}
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className={styles.dots}>
        {locations.map((slide, dotIndex) => (
          <button
            key={slide.id}
            type="button"
            className={dotIndex === index ? `${styles.dot} ${styles.dotActive}` : styles.dot}
            aria-label={t("trips.tripCard.locationIndicator", {
              current: dotIndex + 1,
              total: count,
            })}
            aria-current={dotIndex === index ? "true" : undefined}
            onClick={(event) => {
              stopCardNavigation(event);
              goTo(dotIndex);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function TripCardLocationPlaceholder({
  name,
}: {
  name: string;
}) {
  return (
    <div className={`${styles.slider} ${styles.placeholderSlide}`}>
      <MapPin size={28} aria-hidden />
      <span>{name}</span>
    </div>
  );
}
