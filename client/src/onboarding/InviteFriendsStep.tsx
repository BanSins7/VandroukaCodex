"use client";

import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link2, Mail, Search, X } from "lucide-react";
import { Input, Avatar } from "@/components/ui";
import type { OnboardingParticipant } from "./onboardingTypes";
import { MOCK_INVITE_LINK, SUGGESTED_FRIENDS } from "./onboardingMockData";
import styles from "./InviteFriendsStep.module.scss";

interface InviteFriendsStepProps {
  selectedFriends: OnboardingParticipant[];
  onAddFriend: (friend: OnboardingParticipant) => void;
  onRemoveFriend: (id: string) => void;
  onClearAll: () => void;
}

export function InviteFriendsStep({
  selectedFriends,
  onAddFriend,
  onRemoveFriend,
  onClearAll,
}: InviteFriendsStepProps) {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");

  const selectedIds = useMemo(() => new Set(selectedFriends.map((f) => f.id)), [selectedFriends]);
  const emailSubject = encodeURIComponent("Join my Vandrouka trip");
  const emailBody = encodeURIComponent(`${t("onboarding.inviteFriendsSubtitle")}\n\n${MOCK_INVITE_LINK}`);

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return SUGGESTED_FRIENDS;
    return SUGGESTED_FRIENDS.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.username && f.username.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const totalSelected = selectedFriends.length;

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.inviteFriendsTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.inviteFriendsSubtitle")}</p>

      <div className={styles.inviteActions}>
        <button
          type="button"
          className={styles.actionButton}
          onClick={() => navigator.clipboard?.writeText(MOCK_INVITE_LINK)}
        >
          <Link2 size={16} aria-hidden />
          <span>{t("onboarding.inviteByLink")}</span>
        </button>
        <a
          className={styles.actionButton}
          href={`mailto:?subject=${emailSubject}&body=${emailBody}`}
        >
          <Mail size={16} aria-hidden />
          <span>{t("onboarding.inviteByEmail")}</span>
        </a>
      </div>

      <div className={styles.searchWrap}>
        <Input
          placeholder={t("onboarding.searchPlaceholder")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          iconLeft={<Search size={16} />}
          fieldSize="lg"
          name="invite-search"
          aria-label={t("onboarding.searchPlaceholder")}
        />
      </div>

      <div className={styles.section}>
        <span className={styles.sectionLabel}>{t("onboarding.suggestedFriends")}</span>
        <div className={styles.friendList}>
          {filteredSuggestions.map((friend) => {
            const alreadySelected = selectedIds.has(friend.id);
            return (
              <div key={friend.id} className={styles.friendRow}>
                <div className={styles.friendRowLeft}>
                  <Avatar name={friend.name} size="md" presence={friend.presence ?? null} />
                  <div className={styles.friendIdentity}>
                    <span className={styles.friendName}>{friend.name}</span>
                    {friend.username && <span className={styles.friendHandle}>{friend.username}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${styles.invitePill} ${alreadySelected ? styles.invitePillDone : ""}`}
                  onClick={() => { if (!alreadySelected) onAddFriend(friend); }}
                  disabled={alreadySelected}
                  aria-label={alreadySelected ? t("onboarding.invited") : t("onboarding.invite")}
                >
                  {alreadySelected ? t("onboarding.invited") : t("onboarding.invite")}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {totalSelected > 0 && (
        <div className={styles.section}>
          <div className={styles.selectedHead}>
            <span className={styles.sectionLabel}>
              {t("onboarding.selectedFriends", { count: totalSelected })}
            </span>
            <button
              type="button"
              className={styles.clearBtn}
              onClick={onClearAll}
              aria-label={t("onboarding.clearAll")}
            >
              {t("onboarding.clearAll")}
            </button>
          </div>
          <div className={styles.chips}>
            {selectedFriends.map((f) => (
              <span key={f.id} className={styles.chip}>
                <span className={styles.chipText}>{f.name}</span>
                <button
                  type="button"
                  className={styles.chipX}
                  onClick={() => onRemoveFriend(f.id)}
                  aria-label={t("onboarding.remove", { name: f.name })}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
