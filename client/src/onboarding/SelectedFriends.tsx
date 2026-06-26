"use client";

import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { Avatar } from "@/components/ui";
import type { OnboardingParticipant, OnboardingEmailInvite } from "./onboardingTypes";
import styles from "./SelectedFriends.module.scss";

interface SelectedFriendsProps {
  friends: OnboardingParticipant[];
  emailInvites: OnboardingEmailInvite[];
  onRemoveFriend: (id: string) => void;
  onRemoveEmail: (id: string) => void;
  onClearAll: () => void;
}

export function SelectedFriends({
  friends,
  emailInvites,
  onRemoveFriend,
  onRemoveEmail,
  onClearAll,
}: SelectedFriendsProps) {
  const { t } = useTranslation();
  const total = friends.length + emailInvites.length;

  if (total === 0) return null;

  return (
    <div className={styles.wrapper}>
      <div className={styles.header}>
        <span className={styles.label}>
          {t("onboarding.selectedFriends", { count: total }).toUpperCase()}
        </span>
        <button
          type="button"
          className={styles.clearAll}
          onClick={onClearAll}
          aria-label={t("onboarding.clearAll")}
        >
          {t("onboarding.clearAll")}
        </button>
      </div>
      <div className={styles.chips}>
        {friends.map((f) => (
          <span key={f.id} className={styles.chip}>
            <Avatar name={f.name} size="xs" />
            <span className={styles.chipName}>{f.name}</span>
            <button
              type="button"
              className={styles.chipRemove}
              onClick={() => onRemoveFriend(f.id)}
              aria-label={t("onboarding.remove", { name: f.name })}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        {emailInvites.map((e) => (
          <span key={e.id} className={styles.chip}>
            <span className={styles.chipIcon} aria-hidden>✉</span>
            <span className={styles.chipName}>{e.email}</span>
            <button
              type="button"
              className={styles.chipRemove}
              onClick={() => onRemoveEmail(e.id)}
              aria-label={t("onboarding.removeEmail", { email: e.email })}
            >
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
