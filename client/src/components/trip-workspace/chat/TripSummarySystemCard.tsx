"use client";

import {
  CalendarDays,
  MapPin,
  Route,
  Sparkles,
  Target,
  Train,
  Wallet,
} from "lucide-react";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { buildTripSummaryCardModel } from "@/lib/tripSummarySystemMessage";
import type { Trip } from "@/store/tripsStore";
import styles from "./TripSummarySystemCard.module.scss";

interface TripSummarySystemCardProps {
  trip: Trip;
  onPrompt?: (prompt: string) => void;
}

const ROW_ICONS: Record<string, ReactNode> = {
  departure: <MapPin size={15} aria-hidden />,
  route: <Route size={15} aria-hidden />,
  dates: <CalendarDays size={15} aria-hidden />,
  transport: <Train size={15} aria-hidden />,
  goal: <Target size={15} aria-hidden />,
  budget: <Wallet size={15} aria-hidden />,
};

export function TripSummarySystemCard({ trip, onPrompt }: TripSummarySystemCardProps) {
  const { t, i18n } = useTranslation(undefined, { keyPrefix: "tripWorkspace.chat.tripSummary" });
  const { t: tRoot } = useTranslation();
  const model = buildTripSummaryCardModel(trip, t, tRoot, i18n.language);

  return (
    <div className={styles.content} aria-label={model.title}>
      <header className={styles.header}>
        <h3 className={styles.title}>{model.title}</h3>
        <p className={styles.subtitle}>{model.subtitle}</p>
      </header>

      <section className={styles.section}>
        <p className={styles.sectionLabel}>{t("overview", "Overview")}</p>
        <ul className={styles.rows}>
          {model.rows.map((row) => (
            <li key={row.id} className={styles.row}>
              <span className={styles.rowIcon}>{ROW_ICONS[row.id] ?? <MapPin size={15} />}</span>
              <div className={styles.rowBody}>
                <span className={styles.rowLabel}>{row.label}</span>
                <span className={styles.rowValue}>{row.value}</span>
                {row.hint ? <span className={styles.rowHint}>{row.hint}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.alesyaSection}>
        <p className={styles.sectionLabel}>{model.alesyaTitle}</p>
        <p className={styles.alesyaHint}>{model.alesyaHint}</p>
        {model.alesyaItems.length > 0 ? (
          <div className={styles.chips}>
            {model.alesyaItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={styles.chip}
                onClick={() => onPrompt?.(item.prompt)}
                disabled={!onPrompt}
              >
                <Sparkles size={12} aria-hidden />
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
