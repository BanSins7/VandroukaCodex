"use client";

import { Copy, Mail, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input, Modal } from "@/components/ui";
import modalStyles from "@/components/ui/Modal.module.scss";
import { copyTextToClipboard } from "@/lib/clipboard";
import { buildTripJoinLink } from "@/lib/tripInviteLink";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import styles from "./TripGroupView.module.scss";
import panelStyles from "./TripChatParticipantsPanel.module.scss";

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
  const addPendingInvite = useTripsStore((s) => s.addPendingInvite);
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup", "Создание групп и приглашение участников доступны только в аккаунте.")
  );

  const [inviteOpen, setInviteOpen] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [inviteEmails, setInviteEmails] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const members = trip?.members ?? [];
  const isSolo = trip?.workspaceMode === "solo" || members.length === 0;

  const addEmail = (): boolean => {
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      showToast.error(t("tripWorkspace.group.invalidEmail", "Введите корректный email"));
      return false;
    }
    if (inviteEmails.includes(email)) return false;
    if (members.some((m) => m.email.toLowerCase() === email)) {
      showToast.error(t("tripWorkspace.group.alreadyMember", "Этот пользователь уже в группе"));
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
        showToast.error(t("tripWorkspace.group.invalidEmail", "Введите корректный email"));
        return null;
      }
      if (members.some((m) => m.email.toLowerCase() === email)) {
        showToast.error(t("tripWorkspace.group.alreadyMember", "Этот пользователь уже в группе"));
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
      if (isGuest) {
        const sentAt = new Date().toISOString().split("T")[0];
        batch.forEach((email) => {
          addPendingInvite(trip.id, { email, status: "pending", sentAt });
        });
      } else {
        await sendInvites(trip.id, batch);
      }
      if (isSolo) {
        await updateTrip(trip.id, { workspaceMode: "group" });
      }
      setInviteEmails([]);
      setEmailInput("");
      setInviteOpen(false);
      showToast.success(
        t("tripWorkspace.group.invitesSent", "Приглашения отправлены ({{count}})", { count })
      );
    } catch {
      showToast.error(t("tripWorkspace.group.inviteError", "Не удалось отправить приглашения"));
    } finally {
      setSending(false);
    }
  };

  const handleCopyLink = () => {
    if (!ensureAuth() || !trip) return;
    const link = buildTripJoinLink(trip.id);
    void copyTextToClipboard(link)
      .then(() => {
        showToast.success(t("tripWorkspace.group.linkCopied", "Ссылка скопирована"));
      })
      .catch(() => {
        showToast.error(t("tripWorkspace.group.linkCopyError", "Не удалось скопировать ссылку"));
      });
  };

  const openInviteModal = () => ensureAuth(() => setInviteOpen(true));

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
          data-alesya-target="group-invite"
        >
          {t("tripWorkspace.group.invite", "Пригласить")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          block={variant === "panel"}
          leftIcon={<Copy size={14} />}
          onClick={handleCopyLink}
        >
          {t("tripWorkspace.group.copyLink", "Скопировать ссылку")}
        </Button>
      </div>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t("tripWorkspace.group.inviteTitle", "Пригласить в поездку")}
        subtitle={t("tripWorkspace.group.inviteHint", "Добавьте email участников или отправьте ссылку.")}
        size="sm"
        className={styles.inviteModal}
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
        footerClassName={modalStyles.footerCompact}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" leftIcon={<Copy size={14} />} onClick={handleCopyLink}>
              {t("tripWorkspace.group.copyLink", "Скопировать ссылку")}
            </Button>
            <Button variant="primary" disabled={!canSendInvites || sending} onClick={() => void handleSendInvites()}>
              {sending ? t("common.loading", "Загрузка…") : t("tripWorkspace.group.sendInvites", "Отправить приглашения")}
            </Button>
          </div>
        }
      >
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
            {t("tripWorkspace.group.addEmail", "Добавить")}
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
