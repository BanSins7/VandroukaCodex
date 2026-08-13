"use client";

import { useTranslation } from "react-i18next";
import { TripAlesyaAssistant } from "./TripAlesyaAssistant";
import styles from "./TripAssistantView.module.scss";

export function TripAssistantView({ tripId }: { tripId: string }) {
  const { t } = useTranslation();

  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <h1>{t("tripWorkspace.assistant.personalGuide")}</h1>
      </header>
      <div className={styles.assistant}>
        <TripAlesyaAssistant tripId={tripId} embedded />
      </div>
    </section>
  );
}
