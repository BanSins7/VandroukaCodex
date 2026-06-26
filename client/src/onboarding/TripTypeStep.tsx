"use client";

import { useTranslation } from "react-i18next";
import { User, Users, Plus, X } from "lucide-react";
import { Card, Avatar, Badge, IconButton } from "@/components/ui";
import type { TripType, OnboardingParticipant } from "./onboardingTypes";
import styles from "./TripTypeStep.module.scss";

interface TripTypeStepProps {
  tripType: TripType | null;
  onSelectTripType: (type: TripType) => void;
  selectedFriends: OnboardingParticipant[];
  emailInvitesCount: number;
  onRemoveFriend: (id: string) => void;
  onInviteMore: () => void;
}

export function TripTypeStep({
  tripType,
  onSelectTripType,
  selectedFriends,
  emailInvitesCount,
  onRemoveFriend,
  onInviteMore,
}: TripTypeStepProps) {
  const { t } = useTranslation();
  const totalSelected = selectedFriends.length + emailInvitesCount;

  return (
    <div className={styles.root}>
      <h1 className={styles.title}>{t("onboarding.tripTypeTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.tripTypeSubtitle")}</p>

      <div className={styles.cards}>
        <button
          type="button"
          className={`${styles.typeCard} ${tripType === "solo" ? styles.typeCardActive : ""}`}
          onClick={() => onSelectTripType("solo")}
          aria-pressed={tripType === "solo"}
        >
          <div className={styles.typeCardIcon}>
            <User size={32} />
          </div>
          <span className={styles.typeCardLabel}>{t("onboarding.soloTrip")}</span>
        </button>

        <button
          type="button"
          className={`${styles.typeCard} ${tripType === "friends" ? styles.typeCardActive : ""}`}
          onClick={() => onSelectTripType("friends")}
          aria-pressed={tripType === "friends"}
        >
          <div className={styles.typeCardIcon}>
            <Users size={32} />
          </div>
          <span className={styles.typeCardLabel}>{t("onboarding.tripWithFriends")}</span>
        </button>
      </div>

      {tripType === "friends" && (
        <Card padding="md" elevation="raised" className={styles.inviteCard}>
          <div className={styles.inviteCardHeader}>
            <span className={styles.inviteCardTitle}>{t("onboarding.inviteParticipants")}</span>
            {totalSelected > 0 && (
              <Badge tone="brand" size="sm">
                {t("onboarding.selectedCount", { count: totalSelected })}
              </Badge>
            )}
          </div>

          {selectedFriends.length > 0 && (
            <ul className={styles.participantList} role="list">
              {selectedFriends.map((p) => (
                <li key={p.id} className={styles.participantRow}>
                  <Avatar name={p.name} size="md" presence={p.presence ?? null} />
                  <div className={styles.participantInfo}>
                    <span className={styles.participantName}>{p.name}</span>
                    {p.email && <span className={styles.participantEmail}>{p.email}</span>}
                  </div>
                  <IconButton
                    icon={<X size={14} />}
                    variant="ghost"
                    size="sm"
                    label={t("onboarding.remove", { name: p.name })}
                    onClick={() => onRemoveFriend(p.id)}
                  />
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            className={styles.addMoreBtn}
            onClick={onInviteMore}
            aria-label={t("onboarding.inviteMoreFriends")}
          >
            <Plus size={16} />
            <span>{t("onboarding.inviteMoreFriends")}</span>
          </button>
        </Card>
      )}
    </div>
  );
}
