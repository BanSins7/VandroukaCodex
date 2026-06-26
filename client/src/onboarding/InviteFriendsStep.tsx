"use client";

import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Search, Mail, Link2, ChevronDown, Copy, Check, X } from "lucide-react";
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
  const [showMore, setShowMore] = useState(false);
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
    try {
      await navigator.clipboard.writeText(MOCK_INVITE_LINK);
    } catch { /* noop */ }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  return (
    <div className={styles.root}>
      <h1 className={styles.title}>{t("onboarding.inviteFriendsTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.inviteFriendsSubtitle")}</p>

      <div className={styles.searchBlock}>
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

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("onboarding.suggestedFriends")}</h2>
        <div className={styles.suggestionCard}>
          {filteredSuggestions.map((friend) => {
            const alreadySelected = selectedIds.has(friend.id);
            return (
              <div key={friend.id} className={styles.suggestionRow}>
                <Avatar name={friend.name} size="md" presence={friend.presence ?? null} />
                <div className={styles.suggestionInfo}>
                  <span className={styles.suggestionName}>{friend.name}</span>
                  {friend.username && (
                    <span className={styles.suggestionUsername}>{friend.username}</span>
                  )}
                </div>
                <button
                  type="button"
                  className={`${styles.inviteBtn} ${alreadySelected ? styles.inviteBtnDone : ""}`}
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
      </section>

      {totalSelected > 0 && (
        <section className={styles.section}>
          <div className={styles.selectedHeader}>
            <span className={styles.selectedLabel}>
              {t("onboarding.selectedFriends", { count: totalSelected })}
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
            {selectedFriends.map((f) => (
              <span key={f.id} className={styles.chip}>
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
        </section>
      )}

      <button
        type="button"
        className={styles.moreToggle}
        onClick={() => setShowMore((v) => !v)}
        aria-expanded={showMore}
      >
        <ChevronDown size={14} className={showMore ? styles.chevronOpen : ""} />
        {t("onboarding.moreInviteOptions")}
      </button>

      {showMore && (
        <div className={styles.morePanel}>
          <div className={styles.moreRow}>
            <Mail size={14} />
            <Input
              placeholder={t("onboarding.emailPlaceholder")}
              value={emailInput}
              onChange={(e) => { setEmailInput(e.target.value); setEmailError(""); }}
              name="invite-email"
              error={emailError}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddEmail(); }}
            />
            <Button variant="outline" size="sm" onClick={handleAddEmail}>
              {t("onboarding.addEmail")}
            </Button>
          </div>
          <div className={styles.moreRow}>
            <Link2 size={14} />
            <span className={styles.linkLabel}>{MOCK_INVITE_LINK}</span>
            <Button
              variant={linkCopied ? "primary" : "outline"}
              size="sm"
              onClick={handleCopyLink}
              leftIcon={linkCopied ? <Check size={14} /> : <Copy size={14} />}
            >
              {linkCopied ? t("onboarding.linkCopied") : t("onboarding.copyLink")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
