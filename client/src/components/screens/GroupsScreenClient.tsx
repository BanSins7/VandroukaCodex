"use client";

import { useState } from "react";
import { MessageCircle, Users, Info } from "lucide-react";
import { GroupManagement } from "@/components/GroupManagement";
import { GroupChat } from "@/components/GroupChat";
import { TripChecklist } from "@/components/TripChecklist";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { PageTransition } from "@/components/PageTransition";
import { useGroupChat } from "@/hooks/useGroupChat";
import { cn } from "@/lib/utils";
import styles from "./GroupsScreen.module.scss";

type Tab = "chat" | "members" | "info";

const TABS: { key: Tab; label: string; icon: typeof MessageCircle }[] = [
  { key: "chat",    label: "Чат",         icon: MessageCircle },
  { key: "members", label: "Участники",    icon: Users },
  { key: "info",    label: "Инфо",         icon: Info },
];

export function GroupsScreenClient() {
  const { trips, activeTrip: activeTripId, updateTrip } = useTripsStore();
  const { user } = useAuthStore();
  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;
  const [activeTab, setActiveTab] = useState<Tab>("chat");

  // Инициализируем WS для чата/tasks даже когда чат закрыт
  useGroupChat(activeTrip?.id ?? null, user?.id ?? "");

  return (
    <PageTransition>
      {/* Header — всегда виден (название, статус, кнопка «Пригласить»).
          Контентные секции (детали, заметка, участники, приглашения)
          фильтруются внутри GroupManagement по activeTab. */}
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

        {/* Members — полностью делегирован в GroupManagement (rich cards, prefs, invites). */}
        {activeTab === "members" && null}

        {/* Info: GroupManagement показывает детали/заметку/ссылку (activeTab === 'info'),
            TripChecklist дополняет чек-листом. */}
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
