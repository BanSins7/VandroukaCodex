"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Link2, Loader2, Mail, Search, Send, X } from "lucide-react";
import { Input, Avatar } from "@/components/ui";
import type { OnboardingEmailInvite, OnboardingParticipant } from "./onboardingTypes";
import { useFriendsStore, type FriendModel } from "@/store/friendsStore";
import styles from "./InviteFriendsStep.module.scss";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";

interface InviteFriendsStepProps {
  selectedFriends: OnboardingParticipant[];
  emailInvites: OnboardingEmailInvite[];
  onAddFriend: (friend: OnboardingParticipant) => void;
  onAddEmailInvite: (invite: OnboardingEmailInvite) => Promise<void>;
  onRemoveFriend: (id: string) => void;
  onClearAll: () => void;
  onCreateInviteLink: () => Promise<string>;
}

export function InviteFriendsStep({
  selectedFriends,
  emailInvites,
  onAddFriend,
  onAddEmailInvite,
  onRemoveFriend,
  onClearAll,
  onCreateInviteLink,
}: InviteFriendsStepProps) {
  const { t } = useTranslation();
  const friends = useFriendsStore((state) => state.friends);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);
  const [searchQuery, setSearchQuery] = useState("");
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const emailModalRef = useRef<HTMLDivElement>(null);
  const [emailValue, setEmailValue] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [linkStatus, setLinkStatus] = useState("");
  const [isCreatingLink, setIsCreatingLink] = useState(false);

  useEffect(() => {
    void loadRemoteFriends();
  }, [loadRemoteFriends]);

  const friendSuggestions = useMemo<OnboardingParticipant[]>(
    () =>
      friends.map((friend: FriendModel) => ({
        id: friend.id,
        name: friend.name,
        email: friend.email,
        username: friend.email,
        avatar: friend.avatar,
        presence: friend.online ? "online" : friend.away ? "offline" : undefined,
      })),
    [friends],
  );

  const selectedIds = useMemo(() => new Set(selectedFriends.map((f) => f.id)), [selectedFriends]);
  const invitedEmailSet = useMemo(
    () => new Set(emailInvites.map((invite) => invite.email.toLowerCase())),
    [emailInvites],
  );

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return friendSuggestions;
    return friendSuggestions.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.username && f.username.toLowerCase().includes(q)) ||
        (f.email && f.email.toLowerCase().includes(q))
    );
  }, [friendSuggestions, searchQuery]);

  const totalSelected = selectedFriends.length;
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const openEmailModal = () => {
    setEmailModalOpen(true);
    setEmailSent(false);
    setEmailError("");
  };

  const closeEmailModal = () => {
    setEmailModalOpen(false);
    setEmailValue("");
    setEmailError("");
    setEmailSent(false);
  };

  useAccessibleOverlay({
    open: emailModalOpen,
    containerRef: emailModalRef,
    onClose: closeEmailModal,
  });

  const copyInviteLink = useCallback(async () => {
    if (isCreatingLink) return;
    setIsCreatingLink(true);
    try {
      const url = await onCreateInviteLink();
      await navigator.clipboard?.writeText(url);
      setLinkStatus(t("onboarding.inviteLinkCopied"));
    } catch {
      setLinkStatus(t("onboarding.inviteLinkCopyFailed"));
    }
    setIsCreatingLink(false);
  }, [onCreateInviteLink, t, isCreatingLink]);

  const submitEmailInvite = async () => {
    const email = emailValue.trim().toLowerCase();
    if (!emailRe.test(email)) {
      setEmailError(t("onboarding.invalidEmail"));
      setEmailSent(false);
      return;
    }

    setEmailSending(true);
    try {
      if (!invitedEmailSet.has(email)) {
        await onAddEmailInvite({
          id: `email-${email}`,
          email,
        });
      }
      setEmailValue(email);
      setEmailError("");
      setEmailSent(true);
    } catch {
      setEmailError(t("onboarding.emailInviteFailed"));
      setEmailSent(false);
    } finally {
      setEmailSending(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.inviteFriendsTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.inviteFriendsSubtitle")}</p>

      <div className={styles.inviteActions}>
        <button
          type="button"
          className={styles.actionButton}
          onClick={() => void copyInviteLink()}
          disabled={isCreatingLink}
        >
          {isCreatingLink ? (
            <Loader2 size={16} className={styles.linkSpinner} aria-hidden />
          ) : (
            <Link2 size={16} aria-hidden />
          )}
          <span>{isCreatingLink ? t("onboarding.inviteLinkCreating") : t("onboarding.inviteByLink")}</span>
        </button>
        <button
          type="button"
          className={styles.actionButton}
          onClick={openEmailModal}
        >
          <Mail size={16} aria-hidden />
          <span>{t("onboarding.inviteByEmail")}</span>
        </button>
      </div>
      {linkStatus && <span className={styles.inlineStatus}>{linkStatus}</span>}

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
        <span className={styles.sectionLabel}>
          {t("onboarding.yourFriends")}
        </span>
        <div className={styles.friendList}>
          {filteredSuggestions.length ? filteredSuggestions.map((friend) => {
            const alreadySelected = selectedIds.has(friend.id);
            return (
              <div key={friend.id} className={styles.friendRow}>
                <div className={styles.friendRowLeft}>
                  <Avatar src={friend.avatar} name={friend.name} size="md" presence={friend.presence ?? null} />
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
          }) : (
            <div className={styles.emptyFriends}>
              <Mail size={26} aria-hidden />
              <strong>{t("onboarding.noFriendsYet")}</strong>
              <span>{t("onboarding.noFriendsYetHint")}</span>
            </div>
          )}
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

      {emailInvites.length > 0 && (
        <div className={styles.section}>
          <span className={styles.sectionLabel}>
            {t("onboarding.emailInvitesSent", { count: emailInvites.length })}
          </span>
          <div className={styles.emailChips}>
            {emailInvites.map((invite) => (
              <span key={invite.id} className={styles.emailChip}>
                <Mail size={13} aria-hidden />
                <span>{invite.email}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {emailModalOpen && (
        <div
          className={styles.modalOverlay}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEmailModal();
          }}
        >
          <div
            ref={emailModalRef}
            tabIndex={-1}
            className={styles.emailModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="email-invite-title"
          >
            <button
              type="button"
              className={styles.modalClose}
              onClick={closeEmailModal}
              aria-label={t("onboarding.closeEmailInvite")}
            >
              <X size={18} aria-hidden />
            </button>

            <div className={styles.modalIcon}>
              {emailSent ? <CheckCircle2 size={24} aria-hidden /> : <Mail size={24} aria-hidden />}
            </div>

            <h2 id="email-invite-title" className={styles.modalTitle}>
              {t("onboarding.emailInviteTitle")}
            </h2>
            <p className={styles.modalText}>
              {t("onboarding.emailInviteSubtitle")}
            </p>

            <label className={styles.emailField}>
              <span>{t("onboarding.emailInviteLabel")}</span>
              <input
                type="email"
                value={emailValue}
                onChange={(event) => {
                  setEmailValue(event.target.value);
                  setEmailError("");
                  setEmailSent(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void submitEmailInvite();
                }}
                placeholder={t("onboarding.emailPlaceholder")}
                autoFocus
              />
            </label>

            {emailError && (
              <span className={styles.emailError}>{emailError}</span>
            )}

            {emailSent && (
              <span className={styles.emailSuccess}>
                {t("onboarding.emailInvitePending", { email: emailValue })}
              </span>
            )}

            <button
              type="button"
              className={styles.modalSubmit}
              onClick={() => void submitEmailInvite()}
              disabled={emailSending}
            >
              {emailSending ? <Loader2 size={16} className={styles.linkSpinner} aria-hidden /> : <Send size={16} aria-hidden />}
              <span>{emailSending ? t("common.loading") : t("onboarding.sendInvite")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
