"use client";

import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Search, X, Mail, Link2, ChevronDown, Copy, Check } from "lucide-react";
import { Input, Avatar, Button } from "@/components/ui";
import type { OnboardingParticipant, OnboardingEmailInvite } from "./onboardingTypes";
import { SUGGESTED_FRIENDS, MOCK_INVITE_LINK, createEmailInvite } from "./onboardingMockData";
import styles from "./InviteFriendsStep.module.scss";

interface InviteFriendsStepProps {
  selectedFriends: OnboardingParticipant[];
  emailInvites: OnboardingEmailInvite[];
  onAddFriend: (friend: OnboardingParticipant) => void;
  onRemoveFriend: (id: string) => void;
  onAddEmail: (invite: OnboardingEmailInvite) => void;
  onRemoveEmail: (id: string) => void;
  onClearAll: () => void;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function InviteFriendsStep({
  selectedFriends,
  emailInvites,
  onAddFriend,
  onRemoveFriend,
  onAddEmail,
  onRemoveEmail,
  onClearAll,
}: InviteFriendsStepProps) {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [emailError, setEmailError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

  const selectedIds = useMemo(() => new Set(selectedFriends.map((f) => f.id)), [selectedFriends]);
  const totalSelected = selectedFriends.length + emailInvites.length;

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return SUGGESTED_FRIENDS;
    return SUGGESTED_FRIENDS.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.username && f.username.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const handleAddEmail = () => {
    const trimmed = emailInput.trim();
    if (!trimmed) return;
    if (!isValidEmail(trimmed)) {
      setEmailError(t("onboarding.invalidEmail"));
      return;
    }
    onAddEmail(createEmailInvite(trimmed));
    setEmailInput("");
    setEmailError("");
  };

  const handleCopyLink = async () => {
    try { await navigator.clipboard.writeText(MOCK_INVITE_LINK); } catch { /* noop */ }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.inviteFriendsTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.inviteFriendsSubtitle")}</p>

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

      {/* Suggested Friends */}
      <div className={styles.block}>
        <span className={styles.blockLabel}>{t("onboarding.suggestedFriends")}</span>
        <div className={styles.friendCard}>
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

      {/* Selected Friends */}
      {totalSelected > 0 && (
        <div className={styles.block}>
          <div className={styles.selectedHead}>
            <span className={styles.blockLabel}>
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
            {emailInvites.map((e) => (
              <span key={e.id} className={styles.chip}>
                <span className={styles.chipText}>{e.email}</span>
                <button
                  type="button"
                  className={styles.chipX}
                  onClick={() => onRemoveEmail(e.id)}
                  aria-label={t("onboarding.removeEmail", { email: e.email })}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Collapsed extra options */}
      <button
        type="button"
        className={styles.extraToggle}
        onClick={() => setShowExtra((v) => !v)}
        aria-expanded={showExtra}
      >
        <ChevronDown size={14} className={showExtra ? styles.chevronUp : undefined} />
        {t("onboarding.moreInviteOptions")}
      </button>

      {showExtra && (
        <div className={styles.extraPanel}>
          <div className={styles.extraRow}>
            <Mail size={15} className={styles.extraIcon} />
            <Input
              placeholder={t("onboarding.emailPlaceholder")}
              value={emailInput}
              onChange={(e) => { setEmailInput(e.target.value); setEmailError(""); }}
              name="invite-email"
              error={emailError}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddEmail(); }}
            />
            <button type="button" className={styles.extraAction} onClick={handleAddEmail}>
              {t("onboarding.addEmail")}
            </button>
          </div>
          <div className={styles.extraRow}>
            <Link2 size={15} className={styles.extraIcon} />
            <span className={styles.linkText}>{MOCK_INVITE_LINK}</span>
            <button
              type="button"
              className={styles.extraAction}
              onClick={handleCopyLink}
            >
              {linkCopied ? <Check size={14} /> : <Copy size={14} />}
              {linkCopied ? t("onboarding.linkCopied") : t("onboarding.copyLink")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
