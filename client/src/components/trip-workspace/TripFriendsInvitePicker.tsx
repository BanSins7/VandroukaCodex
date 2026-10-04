"use client";

import { useEffect, useMemo } from "react";
import { Check, UserPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar } from "@/components/ui";
import { useFriendsStore } from "@/store/friendsStore";
import styles from "./TripGroupView.module.scss";

interface TripFriendsInvitePickerProps {
  selectedEmails: string[];
  memberEmails: string[];
  pendingEmails?: string[];
  onToggle: (email: string) => void;
  disabled?: boolean;
  maxSelectable?: number;
}

function normalized(value: string | null | undefined) {
  return String(value ?? "").trim().toLowerCase();
}

export function TripFriendsInvitePicker({
  selectedEmails,
  memberEmails,
  pendingEmails = [],
  onToggle,
  disabled = false,
  maxSelectable = 8,
}: TripFriendsInvitePickerProps) {
  const { t } = useTranslation();
  const friends = useFriendsStore((state) => state.friends);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);

  useEffect(() => {
    void loadRemoteFriends();
  }, [loadRemoteFriends]);

  const selected = useMemo(() => new Set(selectedEmails.map(normalized)), [selectedEmails]);
  const memberSet = useMemo(() => new Set(memberEmails.map(normalized)), [memberEmails]);
  const pendingSet = useMemo(() => new Set(pendingEmails.map(normalized)), [pendingEmails]);

  const availableFriends = useMemo(
    () => friends.filter((friend) => {
      const email = normalized(friend.email);
      return Boolean(email) && !memberSet.has(email) && !pendingSet.has(email);
    }),
    [friends, memberSet, pendingSet],
  );

  if (!availableFriends.length) return null;

  return (
    <section className={styles.friendPicker} aria-label={t("tripWorkspace.group.yourFriends")}>
      <div className={styles.friendPickerHead}>
        <div>
          <strong>{t("tripWorkspace.group.yourFriends")}</strong>
          <span>{t("tripWorkspace.group.yourFriendsHint")}</span>
        </div>
        <UserPlus size={17} aria-hidden />
      </div>
      <div className={styles.friendPickerList}>
        {availableFriends.map((friend) => {
          const email = normalized(friend.email);
          const isSelected = selected.has(email);
          const selectionFull = !isSelected && selected.size >= maxSelectable;
          return (
            <button
              key={friend.id}
              type="button"
              className={`${styles.friendPickerRow} ${isSelected ? styles.friendPickerRowSelected : ""}`}
              onClick={() => onToggle(email)}
              disabled={disabled || selectionFull}
              aria-pressed={isSelected}
            >
              <Avatar src={friend.avatar} name={friend.name} size="sm" />
              <span className={styles.friendPickerIdentity}>
                <strong>{friend.name}</strong>
                <small>{friend.email}</small>
              </span>
              <span className={styles.friendPickerAction}>
                {isSelected ? <Check size={14} aria-hidden /> : <UserPlus size={14} aria-hidden />}
                {isSelected ? t("tripWorkspace.group.friendSelected") : t("tripWorkspace.group.addFriend")}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
