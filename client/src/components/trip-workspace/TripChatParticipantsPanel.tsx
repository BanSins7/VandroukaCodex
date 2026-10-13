"use client";

import { Crown, Users, X } from "lucide-react";
import { useMemo, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Avatar, Badge, ProgressBar } from "@/components/ui";
import { useOptionalGroupChatState } from "@/contexts/GroupChatContext";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore, type TripMember } from "@/store/tripsStore";
import { cn } from "@/lib/utils";
import { memberStatusLabel, readinessScore, statusTone } from "./tripGroupMemberUtils";
import { TripInviteControls } from "./TripInviteControls";
import { TripMemberProfileModal } from "./TripMemberProfileModal";
import styles from "./TripChatParticipantsPanel.module.scss";

interface TripChatParticipantsPanelProps {
  tripId: string;
  open: boolean;
  onClose: () => void;
  variant?: "sidebar" | "sheet";
  overlayRef?: RefObject<HTMLElement | null>;
  onMessageMember?: (memberName: string) => void;
}

export function TripChatParticipantsPanel({
  tripId,
  open,
  onClose,
  variant = "sidebar",
  overlayRef,
  onMessageMember,
}: TripChatParticipantsPanelProps) {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const groupChat = useOptionalGroupChatState();
  const [selectedMember, setSelectedMember] = useState<TripMember | null>(null);

  const members = useMemo(() => {
    const list = trip?.members ?? [];
    const withUser = list.map((m) =>
      m.id === user?.id
        ? { ...m, name: user.name ?? m.name, email: user.email ?? m.email, avatar: user.avatar ?? m.avatar }
        : m
    );
    const me = withUser.filter((m) => m.id === user?.id);
    const others = withUser.filter((m) => m.id !== user?.id);
    return [...me, ...others];
  }, [trip?.members, user?.avatar, user?.email, user?.id, user?.name]);

  const isSolo = trip?.workspaceMode === "solo" || members.length === 0;
  const pendingCount = trip?.pendingInvites?.filter((i) => i.status === "pending").length ?? 0;

  const avgReadiness = members.length
    ? Math.round(members.reduce((sum, m) => sum + readinessScore(m.status), 0) / members.length)
    : 0;

  const onlineUserIds = useMemo(() => {
    const ids = new Set(groupChat?.onlineUsers.map((u) => u.userId) ?? []);
    if (user?.id) ids.add(user.id);
    if (groupChat?.connected) ids.add(user?.id ?? "me");
    return ids;
  }, [groupChat?.connected, groupChat?.onlineUsers, user?.id]);

  const statusLabel = (status: TripMember["status"] | undefined) => memberStatusLabel(status, t);

  const isOnline = (memberId: string) => onlineUserIds.has(memberId);

  if (!open) {
    return null;
  }

  return (
    <>
      <aside
        ref={variant === "sheet" ? overlayRef : undefined}
        role={variant === "sheet" ? "dialog" : undefined}
        aria-modal={variant === "sheet" ? true : undefined}
        tabIndex={variant === "sheet" ? -1 : undefined}
        className={cn(styles.panel, variant === "sheet" && styles.sheet, open && styles.open)}
        aria-label={t("tripWorkspace.chat.participantsPanel.title")}
      >
        <div className={styles.header}>
          <h2>{t("tripWorkspace.chat.participantsPanel.title")}</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={t("tripWorkspace.chat.participantsPanel.close")}
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className={styles.body}>
          {!isSolo && (
            <div className={styles.summary}>
              <div className={styles.summaryStat}>
                <span className={styles.summaryLabel}>
                  {t("tripWorkspace.chat.participantsPanel.memberCount", {
                    count: members.length,
                  })}
                </span>
              </div>
              <div className={styles.summaryStat}>
                <span className={styles.summaryLabel}>
                  {t("tripWorkspace.chat.participantsPanel.readiness")}
                </span>
                <strong className={styles.summaryValue}>{avgReadiness}%</strong>
                <ProgressBar value={avgReadiness} size="sm" className={styles.summaryBar} />
              </div>
              {pendingCount > 0 && (
                <div className={styles.summaryStat}>
                  <span className={styles.summaryLabel}>
                    {t("tripWorkspace.chat.participantsPanel.pendingInvites", {
                      count: pendingCount,
                    })}
                  </span>
                </div>
              )}
            </div>
          )}

          {isSolo ? (
            <div className={styles.solo}>
              <div className={styles.soloIcon}>
                <Users size={22} aria-hidden />
              </div>
              <p className={styles.soloTitle}>
                {t("tripWorkspace.chat.participantsPanel.soloTitle")}
              </p>
              <p className={styles.soloHint}>
                {t(
                  "tripWorkspace.chat.participantsPanel.soloHint"
                )}
              </p>
              <TripInviteControls tripId={tripId} variant="panel" className={styles.soloInvite} />
            </div>
          ) : (
            <ul className={styles.memberList}>
              {members.map((member) => (
                <li key={member.id}>
                  <button
                    type="button"
                    className={styles.memberRow}
                    onClick={() => setSelectedMember(member)}
                  >
                    <Avatar
                      src={member.avatar}
                      name={member.name}
                      size="md"
                      presence={isOnline(member.id) ? "online" : null}
                    />
                    <div className={styles.memberMain}>
                      <div className={styles.memberNameRow}>
                        <span className={styles.memberName}>{member.name}</span>
                        {member.role === "organizer" && (
                          <span className={styles.organizer}>
                            <Crown size={11} aria-hidden />
                            {t("tripWorkspace.participants.organizer")}
                          </span>
                        )}
                      </div>
                      <div className={styles.memberMeta}>
                        {isOnline(member.id) && (
                          <span className={styles.online}>
                            {t("tripWorkspace.chat.participantsPanel.online")}
                          </span>
                        )}
                        {member.location && <span className={styles.location}>{member.location}</span>}
                      </div>
                      <Badge tone={statusTone(member.status)} size="sm">
                        {statusLabel(member.status)}
                      </Badge>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!isSolo && (
          <div className={styles.footer}>
            <TripInviteControls tripId={tripId} variant="panel" />
          </div>
        )}
      </aside>

      <TripMemberProfileModal
        tripId={tripId}
        member={selectedMember}
        onClose={() => setSelectedMember(null)}
        onMessageMember={() => {
          if (selectedMember && onMessageMember) {
            onMessageMember(selectedMember.name);
          }
          setSelectedMember(null);
        }}
      />
    </>
  );
}
