"use client";

import { useState } from "react";
import { MessageCircle, Users, Info, UserX } from "lucide-react";
import { GroupManagement } from "@/components/GroupManagement";
import { GroupChat } from "@/components/GroupChat";
import { TripChecklist } from "@/components/TripChecklist";
import { useTripsStore, type TripMember, type PendingInvite } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { PageTransition } from "@/components/PageTransition";
import { useGroupChat } from "@/hooks/useGroupChat";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/utils";
import styles from "./GroupsScreen.module.scss";

type Tab = "chat" | "members" | "info";

const TABS: { key: Tab; label: string; icon: typeof MessageCircle }[] = [
  { key: "chat",    label: "Чат",         icon: MessageCircle },
  { key: "members", label: "Участники",    icon: Users },
  { key: "info",    label: "Инфо",         icon: Info },
];

const ROLE_LABELS: Record<TripMember["role"], string> = {
  organizer: "Организатор",
  member: "Участник",
};

export function GroupsScreenClient() {
  const { trips, activeTrip: activeTripId, updateTrip } = useTripsStore();
  const { user } = useAuthStore();
  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;
  const [activeTab, setActiveTab] = useState<Tab>("chat");

  const members: TripMember[] = activeTrip?.members ?? [];
  const pending: PendingInvite[] = activeTrip?.pendingInvites ?? [];

  // Инициализируем WS для tasks даже когда чат закрыт
  useGroupChat(activeTrip?.id ?? null, user?.id ?? "");

  return (
    <PageTransition>
      {/* Header — всегда виден */}
      <GroupManagement
        groupId={activeTrip?.id ?? "default-group"}
        groupName={activeTrip?.name ?? "Моя группа"}
        onUpdateGroup={(name) => { if (activeTrip) updateTrip(activeTrip.id, { name }); }}
        activeTab={activeTab}
      />

      {/* Таб-навигация */}
      <div className={styles.tabBar}>
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            className={cn(styles.tab, activeTab === key && styles.tabActive)}
            onClick={() => setActiveTab(key)}
            aria-selected={activeTab === key}
            role="tab"
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Контент табов */}
      <div className={styles.tabContent}>
        {activeTab === "chat" && (
          <GroupChat
            groupId={activeTrip?.id ?? "default-group"}
            currentUserId={user?.id ?? "user-1"}
            isOpen={true}
            onClose={() => {}}
            variant="inline"
          />
        )}

        {activeTab === "members" && (
          <div>
            {members.length === 0 && pending.length === 0 ? (
              <div className={styles.emptyMembers}>
                <UserX size={40} />
                <p className={styles.emptyMembersTitle}>Нет участников</p>
                <p className={styles.emptyMembersText}>
                  Пригласите участников в поездку через раздел управления группой.
                </p>
              </div>
            ) : (
              <>
                {members.length > 0 && (
                  <div className={styles.membersList}>
                    {members.map((m) => (
                      <div key={m.id} className={styles.memberRow}>
                        <Avatar
                          src={m.avatar}
                          name={m.name}
                          size="md"
                        />
                        <div className={styles.memberInfo}>
                          <div className={styles.memberName}>{m.name}</div>
                          <div className={styles.memberEmail}>{m.email}</div>
                        </div>
                        <span
                          className={cn(
                            styles.memberBadge,
                            m.role === "organizer" ? styles.badgeOrganizer : styles.badgeMember
                          )}
                        >
                          {ROLE_LABELS[m.role]}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {pending.length > 0 && (
                  <div className={styles.pendingSection}>
                    <div className={styles.pendingTitle}>Приглашены</div>
                    {pending.map((inv) => (
                      <div key={inv.email} className={styles.pendingRow}>
                        <span className={styles.pendingEmail}>{inv.email}</span>
                        <span className={styles.pendingStatus}>
                          {inv.status === "pending" ? "ожидает" :
                           inv.status === "accepted" ? "принял" : "отклонил"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === "info" && activeTrip && (
          <div className={styles.tabInfo}>
            <TripChecklist
              tripId={activeTrip.id}
              members={activeTrip.members ?? []}
            />
          </div>
        )}
      </div>
    </PageTransition>
  );
}
