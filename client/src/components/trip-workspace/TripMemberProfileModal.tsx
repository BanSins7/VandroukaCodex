"use client";

import { Copy, Crown, MapPin, MessageSquare, UserMinus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar, Badge, Button, Modal } from "@/components/ui";
import { formatDisplayDate } from "@/lib/dateUtils";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore, type TripMember } from "@/store/tripsStore";
import {
  memberStatusLabel,
  readinessScore,
  STATUS_OPTIONS,
  statusTone,
  type MemberStatus,
} from "./tripGroupMemberUtils";
import styles from "./TripGroupView.module.scss";

interface TripMemberProfileModalProps {
  tripId: string;
  member: TripMember | null;
  onClose: () => void;
  /** When omitted, "Message in chat" closes the profile only. */
  onMessageMember?: () => void;
}

export function TripMemberProfileModal({
  tripId,
  member,
  onClose,
  onMessageMember,
}: TripMemberProfileModalProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const removeMember = useTripsStore((s) => s.removeMember);
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup", "Создание групп и приглашение участников доступны только в аккаунте.")
  );

  const members = trip?.members ?? [];
  const isOrganizer =
    trip?.ownerId === user?.id || members.find((m) => m.id === user?.id)?.role === "organizer";

  const statusLabel = (status: TripMember["status"] | undefined) =>
    memberStatusLabel(status, t);

  const handleCopyMemberEmail = (email: string) => {
    void navigator.clipboard?.writeText(email).then(() => {
      showToast.success(t("tripWorkspace.group.memberEmailCopied", "Email скопирован"));
    }).catch(() => {
      showToast.error(t("tripWorkspace.group.linkCopyError", "Не удалось скопировать"));
    });
  };

  const updateMemberStatus = async (memberId: string, status: MemberStatus) => {
    if (!trip) return;
    const nextMembers = trip.members.map((m) => (m.id === memberId ? { ...m, status } : m));
    await updateTrip(trip.id, { members: nextMembers });
    showToast.success(t("tripWorkspace.group.statusUpdated", "Статус обновлён"));
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!ensureAuth() || !trip) return;
    await removeMember(trip.id, memberId);
    onClose();
    showToast.success(t("tripWorkspace.group.memberRemoved", "Участник удалён"));
  };

  const handleMessageMember = () => {
    if (onMessageMember) {
      onMessageMember();
    } else {
      onClose();
    }
  };

  return (
    <>
      <Modal
        open={!!member}
        onClose={onClose}
        size="sm"
        hideCloseButton
        className={styles.memberProfileModal}
        bodyClassName={styles.memberProfileBody}
      >
        {member && (
          <div className={styles.memberProfile}>
            <div className={styles.memberProfileBanner} aria-hidden />
            <button
              type="button"
              className={styles.memberProfileClose}
              onClick={onClose}
              aria-label={t("common.close", "Закрыть")}
            >
              <X size={16} />
            </button>

            <div className={styles.memberProfileAvatar}>
              <Avatar src={member.avatar} name={member.name} size="xl" />
            </div>

            <div className={styles.memberProfileIdentity}>
              <div className={styles.memberProfileNameRow}>
                <h2>{member.name}</h2>
                {member.role === "organizer" && (
                  <Badge tone="brand" size="sm">
                    <Crown size={11} aria-hidden />
                    {t("tripWorkspace.participants.organizer", "Организатор")}
                  </Badge>
                )}
              </div>
              <p className={styles.memberProfileEmail}>{member.email}</p>
            </div>

            <div className={styles.memberProfileMeta}>
              <Badge tone={statusTone(member.status)} size="sm">
                {statusLabel(member.status)}
              </Badge>
              {member.location && (
                <span className={styles.memberProfileMetaItem}>
                  <MapPin size={13} aria-hidden />
                  {member.location}
                </span>
              )}
              <span className={styles.memberProfileMetaItem}>
                {t("tripWorkspace.group.memberJoined", "В группе с {{date}}", {
                  date: formatDisplayDate(member.joinedAt, i18n.language),
                })}
              </span>
              <span className={styles.memberProfileMetaItem}>
                {t("tripWorkspace.group.memberReadiness", "Готовность {{percent}}%", {
                  percent: readinessScore(member.status),
                })}
              </span>
            </div>

            {(member.preferences?.dietaryRestrictions || member.preferences?.bringing) && (
              <div className={styles.memberProfileFacts}>
                {member.preferences?.dietaryRestrictions && (
                  <p>
                    <strong>{t("tripWorkspace.group.prefsDiet", "Диета")}:</strong>{" "}
                    {member.preferences.dietaryRestrictions}
                  </p>
                )}
                {member.preferences?.bringing && (
                  <p>
                    <strong>{t("tripWorkspace.group.prefsBringing", "Берёт с собой")}:</strong>{" "}
                    {member.preferences.bringing}
                  </p>
                )}
              </div>
            )}

            {member.id === user?.id && (
              <div className={styles.memberProfileStatus}>
                <span className={styles.fieldLabel}>{t("tripWorkspace.group.myStatus", "Мой статус")}</span>
                <div className={styles.statusPicker}>
                  {STATUS_OPTIONS.map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={cn(styles.statusOption, member.status === status && styles.statusOptionActive)}
                      onClick={() => void updateMemberStatus(member.id, status)}
                    >
                      {statusLabel(status)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <ul className={styles.memberProfileActions}>
              <li>
                <button type="button" className={styles.memberAction} onClick={handleMessageMember}>
                  <MessageSquare size={16} aria-hidden />
                  {t("tripWorkspace.group.messageMember", "Написать в чат")}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={styles.memberAction}
                  onClick={() => handleCopyMemberEmail(member.email)}
                >
                  <Copy size={16} aria-hidden />
                  {t("tripWorkspace.group.copyMemberEmail", "Скопировать email")}
                </button>
              </li>
              {isOrganizer && member.id !== user?.id && (
                <li>
                  <button
                    type="button"
                    className={cn(styles.memberAction, styles.memberActionDanger)}
                    onClick={() => void handleRemoveMember(member.id)}
                  >
                    <UserMinus size={16} aria-hidden />
                    {t("tripWorkspace.group.removeFromGroup", "Убрать из группы")}
                  </button>
                </li>
              )}
            </ul>
          </div>
        )}
      </Modal>
      {gate}
    </>
  );
}
