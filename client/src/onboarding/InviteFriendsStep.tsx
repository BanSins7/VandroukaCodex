"use client";

import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Search, Plus, Copy, Mail, Link2, Check } from "lucide-react";
import { Input, Avatar, Button } from "@/components/ui";
import { SelectedFriends } from "./SelectedFriends";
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
  const [emailInput, setEmailInput] = useState("");
  const [emailError, setEmailError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

  const selectedIds = useMemo(() => new Set(selectedFriends.map((f) => f.id)), [selectedFriends]);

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
    } catch {
      // fallback — no backend
    }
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
        <ul className={styles.suggestionList} role="list">
          {filteredSuggestions.map((friend) => {
            const alreadySelected = selectedIds.has(friend.id);
            return (
              <li key={friend.id} className={styles.suggestionRow}>
                <Avatar name={friend.name} size="md" presence={friend.presence ?? null} />
                <div className={styles.suggestionInfo}>
                  <span className={styles.suggestionName}>{friend.name}</span>
                  {friend.username && (
                    <span className={styles.suggestionUsername}>{friend.username}</span>
                  )}
                </div>
                <Button
                  variant={alreadySelected ? "ghost" : "outline"}
                  size="sm"
                  onClick={() => {
                    if (!alreadySelected) onAddFriend(friend);
                  }}
                  disabled={alreadySelected}
                >
                  {alreadySelected ? t("onboarding.invited") : t("onboarding.invite")}
                </Button>
              </li>
            );
          })}
        </ul>
      </section>

      <SelectedFriends
        friends={selectedFriends}
        emailInvites={emailInvites}
        onRemoveFriend={onRemoveFriend}
        onRemoveEmail={onRemoveEmail}
        onClearAll={onClearAll}
      />

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("onboarding.inviteByEmail")}</h2>
        <div className={styles.emailRow}>
          <Input
            placeholder={t("onboarding.emailPlaceholder")}
            value={emailInput}
            onChange={(e) => {
              setEmailInput(e.target.value);
              setEmailError("");
            }}
            iconLeft={<Mail size={16} />}
            name="invite-email"
            error={emailError}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddEmail();
            }}
          />
          <Button variant="primary" size="md" onClick={handleAddEmail}>
            <Plus size={16} />
            {t("onboarding.addEmail")}
          </Button>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("onboarding.inviteByLink")}</h2>
        <div className={styles.linkRow}>
          <Input
            value={MOCK_INVITE_LINK}
            readOnly
            iconLeft={<Link2 size={16} />}
            name="invite-link"
          />
          <Button
            variant={linkCopied ? "primary" : "secondary"}
            size="md"
            onClick={handleCopyLink}
            leftIcon={linkCopied ? <Check size={16} /> : <Copy size={16} />}
          >
            {linkCopied ? t("onboarding.linkCopied") : t("onboarding.copyLink")}
          </Button>
        </div>
      </section>
    </div>
  );
}
