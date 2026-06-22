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
import { useTranslation } from "react-i18next";
import styles from "./GroupsScreen.module.scss";

type Tab = "chat" | "members" | "info";

const TABS: { key: Tab; labelKey: string; icon: typeof MessageCircle }[] = [
  { key: "chat",    labelKey: "groupsExtra.tabChat",    icon: MessageCircle },
  { key: "members", labelKey: "groupsExtra.tabMembers", icon: Users },
  { key: "info",    labelKey: "groupsExtra.tabInfo",    icon: Info },
];

export function GroupsScreenClient() {
  const { t } = useTranslation();
  const { trips, activeTrip: activeTripId, updateTrip } = useTripsStore();
  const { user } = useAuthStore();
  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;
  const [activeTab, setActiveTab] = useState<Tab>("chat");

  // Инициализируем WS для чата/tasks даже когда чат закрыт
  useGroupChat(activeTrip?.id ?? null, user?.id ?? "");

  return (
    <PageTransition fullscreen>
      {/* Таб-навигация — наверху */}
      <div className={styles.tabsWrapper}>
        <div className={styles.tabBar}>
          {TABS.map(({ key, labelKey, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={cn(styles.tab, activeTab === key && styles.tabActive)}
              onClick={() => setActiveTab(key)}
              aria-selected={activeTab === key}
              role="tab"
            >
              <Icon size={16} />
              <span>{t(labelKey)}</span>
            </button>
          ))}
        </div>

        {/* Контент табов — всё под вкладками */}
        <div className={styles.tabContent}>
          {activeTab === "chat" && (
            <div className={styles.chatTabLayout}>
              <GroupManagement
                groupId={activeTrip?.id ?? "default-group"}
                groupName={activeTrip?.name ?? t("groupsExtra.defaultName", "Моя группа")}
                onUpdateGroup={(name) => { if (activeTrip) updateTrip(activeTrip.id, { name }); }}
                activeTab={activeTab}
              />
              <div className={styles.chatContainer}>
                <GroupChat
                  groupId={activeTrip?.id ?? "default-group"}
                  currentUserId={user?.id ?? "user-1"}
                  isOpen={true}
                  onClose={() => {}}
                  variant="inline"
                />
              </div>
            </div>
          )}

          {activeTab === "members" && (
            <div className={styles.scrollContent}>
              <GroupManagement
                groupId={activeTrip?.id ?? "default-group"}
                groupName={activeTrip?.name ?? t("groupsExtra.defaultName", "Моя группа")}
                onUpdateGroup={(name) => { if (activeTrip) updateTrip(activeTrip.id, { name }); }}
                activeTab={activeTab}
              />
            </div>
          )}

          {activeTab === "info" && (
            <div className={styles.scrollContent}>
              <GroupManagement
                groupId={activeTrip?.id ?? "default-group"}
                groupName={activeTrip?.name ?? t("groupsExtra.defaultName", "Моя группа")}
                onUpdateGroup={(name) => { if (activeTrip) updateTrip(activeTrip.id, { name }); }}
                activeTab={activeTab}
              />
              {activeTrip && (
                <div className={styles.tabInfo}>
                  <TripChecklist
                    tripId={activeTrip.id}
                    members={activeTrip.members ?? []}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
