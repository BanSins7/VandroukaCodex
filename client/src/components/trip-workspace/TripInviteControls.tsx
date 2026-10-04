"use client";

import { Mail, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input, Modal } from "@/components/ui";
import modalStyles from "@/components/ui/Modal.module.scss";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import styles from "./TripGroupView.module.scss";
import panelStyles from "./TripChatParticipantsPanel.module.scss";
import { GroupBillingModePicker } from "./GroupBillingModePicker";
import { TripFriendsInvitePicker } from "./TripFriendsInvitePicker";

interface TripInviteControlsProps {
  tripId: string;
  variant?: "panel" | "inline";
  className?: string;
}

export function TripInviteControls({ tripId, variant = "panel", className }: TripInviteControlsProps) {
  const { t } = useTranslation();
  const { isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const sendInvites = useTripsStore((s) => s.sendInvites);
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup")
  );

  const [inviteOpen, setInviteOpen] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [inviteEmails, setInviteEmails] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const members = trip?.members ?? [];
  const isSolo = trip?.workspaceMode !== "group";
  const pendingInvites = trip?.pendingInvites?.filter((invite) => invite.status === "pending") ?? [];
  const activeReservations = pendingInvites.length;
  const hasCapacity = members.length + activeReservations < 8;
  const canInvite = trip?.permissions?.can_invite ?? true;

  const toggleFriendEmail = (email: string) => {
    setInviteEmails((current) => current.includes(email)
      ? current.filter((value) => value !== email)
      : [...current, email]);
  };

  const addEmail = (): boolean => {
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      showToast.error(t("tripWorkspace.group.invalidEmail"));
      return false;
    }
    if (inviteEmails.includes(email)) return false;
    if (members.some((m) => m.email.toLowerCase() === email)) {
      showToast.error(t("tripWorkspace.group.alreadyMember"));
      return false;
    }
    setInviteEmails((prev) => [...prev, email]);
    setEmailInput("");
    return true;
  };

  const buildInviteBatch = (): string[] | null => {
    const batch = [...inviteEmails];
    const pending = emailInput.trim().toLowerCase();
    if (pending && !batch.includes(pending)) {
      batch.push(pending);
    }
    if (batch.length === 0) return null;

    for (const email of batch) {
      if (!email.includes("@")) {
        showToast.error(t("tripWorkspace.group.invalidEmail"));
        return null;
      }
      if (members.some((m) => m.email.toLowerCase() === email)) {
        showToast.error(t("tripWorkspace.group.alreadyMember"));
        return null;
      }
    }

    return batch;
  };

  const pendingEmail = emailInput.trim().toLowerCase();
  const canSendInvites =
    inviteEmails.length > 0 || (pendingEmail.length > 0 && pendingEmail.includes("@"));

  const handleSendInvites = async () => {
    if (!ensureAuth() || !trip) return;
    const batch = buildInviteBatch();
    if (!batch) return;

    setSending(true);
    const count = batch.length;
    try {
      if (isGuest) return;
      if (isSolo) {
        await updateTrip(trip.id, { workspaceMode: "group" });
      }
      await sendInvites(trip.id, batch);
      setInviteEmails([]);
      setEmailInput("");
      setInviteOpen(false);
      showToast.success(
        t("tripWorkspace.group.invitesSent", { count })
      );
    } catch {
      showToast.error(t("tripWorkspace.group.inviteError"));
    } finally {
      setSending(false);
    }
  };

  const openInviteModal = () => ensureAuth(() => setInviteOpen(true));

  if (!canInvite) return null;

  return (
    <>
      <div className={cn(variant === "panel" ? panelStyles.inviteActions : styles.soloActions, className)}>
        <Button
          type="button"
          variant="primary"
          size="sm"
          block={variant === "panel"}
          leftIcon={<UserPlus size={14} />}
          onClick={openInviteModal}
          disabled={!hasCapacity}
          data-alesya-target="group-invite"
        >
          {t("tripWorkspace.group.invite")}
        </Button>
      </div>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t("tripWorkspace.group.inviteTitle")}
        subtitle={t("tripWorkspace.group.inviteHint")}
        size="sm"
        className={styles.inviteModal}
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
        footerClassName={modalStyles.footerCompact}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="primary" disabled={!canSendInvites || sending} onClick={() => void handleSendInvites()}>
              {sending ? t("common.loading") : t("tripWorkspace.group.sendInvites")}
            </Button>
          </div>
        }
      >
        <GroupBillingModePicker tripId={tripId} disabled={sending} />
        <TripFriendsInvitePicker
          selectedEmails={inviteEmails}
          memberEmails={members.map((member) => member.email)}
          pendingEmails={pendingInvites.map((invite) => invite.email ?? "")}
          onToggle={toggleFriendEmail}
          disabled={sending}
          maxSelectable={Math.max(0, 8 - members.length - activeReservations)}
        />
        <div className={styles.emailDivider}><span>{t("tripWorkspace.group.orInviteByEmail")}</span></div>
        <div className={styles.emailRow}>
          <Input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="friend@example.com"
            iconLeft={<Mail size={15} />}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addEmail();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={addEmail}>
            {t("tripWorkspace.group.addEmail")}
          </Button>
        </div>
        {inviteEmails.length > 0 && (
          <ul className={styles.emailList}>
            {inviteEmails.map((email) => (
              <li key={email}>
                <span>{email}</span>
                <button type="button" onClick={() => setInviteEmails((prev) => prev.filter((e) => e !== email))}>
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      {gate}
    </>
  );
}
