"use client";

import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, LayoutGrid, MapPin, Plus, Receipt, Route, Users, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { GroupChat } from "@/components/GroupChat";
import { Avatar, AvatarGroup } from "@/components/ui";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useOptionalGroupChatContext } from "@/contexts/GroupChatContext";
import { useTripEstimateSummary } from "@/hooks/useTripEstimateSummary";
import { getTripProgress } from "@/lib/groupTripProgress";
import { formatDisplayDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import type { ContextTab } from "./GroupContextPanel";
import styles from "./GroupMessenger.module.scss";

interface GroupMessengerProps {
  tripId: string | null;
  onOpenContext: (tab?: ContextTab) => void;
  onInvite: () => void;
  onSwitchTrip?: () => void;
  showMobileTripSwitcher?: boolean;
  onRegisterAlisa?: (send: (text: string) => void) => void;
}

function MessengerEmpty({ onSwitchTrip, showMobileTripSwitcher }: Pick<GroupMessengerProps, "onSwitchTrip" | "showMobileTripSwitcher">) {
  const { t } = useTranslation();

  return (
    <div className={styles.empty}>
      <div className={styles.emptyIcon}>
        <Users size={28} />
      </div>
      <h3>{t("groupsMessenger.noTripTitle", "Выберите группу")}</h3>
      <p>{t("groupsMessenger.noTripSub", "Создайте группу или выберите из списка слева")}</p>
      <ul className={styles.emptySteps}>
        <li>{t("groupsMessenger.emptyStep1", "Пригласите друзей")}</li>
        <li>{t("groupsMessenger.emptyStep2", "Обсудите места в чате")}</li>
        <li>{t("groupsMessenger.emptyStep3", "Алиса соберёт маршрут и смету")}</li>
      </ul>
      {showMobileTripSwitcher && onSwitchTrip && (
        <button type="button" className={styles.emptyCta} onClick={onSwitchTrip}>
          {t("groupsMessenger.openGroups", "Открыть группы")}
        </button>
      )}
    </div>
  );
}

function MessengerConnected({
  tripId,
  onOpenContext,
  onInvite,
  onSwitchTrip,
  showMobileTripSwitcher,
  onRegisterAlisa,
}: GroupMessengerProps & { tripId: string }) {
  const { t, i18n } = useTranslation();
  const { trips } = useTripsStore();
  const { user } = useAuthStore();
  const { ensureAuth } = useAuthGate(
    t("authGate.descGroup", "Создание групп и приглашение участников доступны только в аккаунте.")
  );
  const chatCtx = useOptionalGroupChatContext();
  const connected = chatCtx?.connected ?? false;
  const onlineUsers = chatCtx?.onlineUsers ?? [];

  const activeTrip = trips.find((tr) => tr.id === tripId)!;
  const estimate = useTripEstimateSummary(activeTrip);
  const progress = useMemo(() => getTripProgress(activeTrip), [activeTrip]);
  const pointCount = activeTrip.route?.points?.length ?? activeTrip.routePoints?.length ?? 0;

  const participants = useMemo(() => {
    const members = activeTrip.members ?? [];
    return [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you", "Вы"), avatar: user?.avatar },
      ...members
        .filter((m) => m.id !== user?.id)
        .map((m) => ({ id: m.id, name: m.name, avatar: m.avatar })),
    ];
  }, [activeTrip.members, user, t]);

  const onlineCount = Math.max(onlineUsers.length, connected ? 1 : 0);

  // Дни до поездки
  const daysLeft = useMemo(() => {
    if (!activeTrip.endDate) return null;
    const end = new Date(activeTrip.endDate);
    const now = new Date();
    const diff = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
  }, [activeTrip.endDate]);

  // Статус поездки
  const tripStatus = useMemo(() => {
    if (progress.percent === 100) return { label: t("groupsMessenger.tripReady", "Готова"), icon: CheckCircle2, color: "success" };
    if (daysLeft !== null && daysLeft <= 3) return { label: t("groupsMessenger.tripSoon", "Скоро"), icon: Calendar, color: "warning" };
    if (progress.percent >= 60) return { label: t("groupsMessenger.tripPlanning", "Планирование"), icon: Route, color: "info" };
    return { label: t("groupsMessenger.tripStarting", "Начало"), icon: Users, color: "default" };
  }, [progress.percent, daysLeft, t]);

  const StatusIcon = tripStatus.icon;
  const [toolbarPortal, setToolbarPortal] = useState<HTMLElement | null>(null);

  return (
    <div className={styles.messenger}>
      <header className={styles.header}>
        <div className={styles.headerMain}>
          {showMobileTripSwitcher && (
            <button
              type="button"
              className={styles.tripSwitchBtn}
              onClick={onSwitchTrip}
              aria-label={t("groupsMessenger.switchTrip", "Сменить группу")}
            >
              <Users size={16} />
            </button>
          )}
          <button
            type="button"
            className={styles.avatarBtn}
            onClick={() => onOpenContext("group")}
            aria-label={t("groupsMessenger.openMembers", "Участники")}
          >
            <AvatarGroup max={3}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="sm" />
              ))}
            </AvatarGroup>
          </button>
          <div className={styles.headerInfo}>
            <div className={styles.headerTitleRow}>
              <span className={styles.headerTitle}>{activeTrip.name}</span>
              <span className={cn(styles.statusBadge, styles[tripStatus.color])}>
                <StatusIcon size={12} />
                {tripStatus.label}
              </span>
            </div>
            <div className={styles.headerMeta}>
              <span>
                {connected
                  ? t("groupsMessenger.onlineStatus", "{{online}} онлайн из {{total}}", {
                      online: onlineCount,
                      total: participants.length,
                    })
                  : t("groupsMessenger.offlineStatus", "Офлайн")}
              </span>
              {activeTrip.startDate && activeTrip.endDate && (
                <span className={styles.metaDivider}>•</span>
              )}
              {activeTrip.startDate && activeTrip.endDate && (
                <span>
                  {formatDisplayDate(activeTrip.startDate, i18n.language)} — {formatDisplayDate(activeTrip.endDate, i18n.language)}
                  {daysLeft !== null && daysLeft > 0 && (
                    <span className={cn(styles.daysLeft, daysLeft <= 3 && styles.urgent)}>
                      {' '}{t("groupsMessenger.daysLeft", "осталось {{days}} д.", { count: daysLeft })}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.headerToolbarSlot} ref={setToolbarPortal} />
          <button
            type="button"
            className={styles.actionBtn}
            onClick={() => ensureAuth(onInvite)}
            title={t("groupsExtra.invite", "Пригласить")}
          >
            <Plus size={18} />
            <span className={styles.actionLabel}>{t("groupsExtra.invite", "Пригласить")}</span>
          </button>
          <button
            type="button"
            className={cn(styles.actionBtn, styles.contextBtn)}
            onClick={() => onOpenContext("plan")}
            title={t("groupsMessenger.contextPanel", "План поездки")}
          >
            <LayoutGrid size={18} />
            <span className={styles.actionLabel}>{t("groupsMessenger.tabPlan", "План")}</span>
          </button>
        </div>
      </header>

      {/* Прогресс бар */}
      <div className={styles.progressStrip}>
        <div className={styles.progressInfo}>
          <span className={styles.progressLabel}>{t("groupsMessenger.progress", "Прогресс")}</span>
          <span className={styles.progressValue}>{progress.percent}%</span>
        </div>
        <ProgressBar value={progress.percent} className={styles.progressBar} />
        <span className={styles.progressCurrent}>
          {t(`groupsMessenger.step${tripStatus.label.charAt(0).toUpperCase() + tripStatus.label.slice(1)}`, tripStatus.label)}
        </span>
      </div>

      <div className={styles.statsStrip}>
        <button type="button" className={styles.statPill} onClick={() => onOpenContext("plan")}>
          <Route size={13} />
          <span>{pointCount}</span>
          <span className={styles.statLabel}>{t("groupsMessenger.routePoints", "точек")}</span>
        </button>
        <button type="button" className={styles.statPill} onClick={() => onOpenContext("plan")}>
          <Receipt size={13} />
          <span>{estimate.total > 0 ? estimate.total : "—"}</span>
          <span className={styles.statLabel}>BYN</span>
        </button>
        {estimate.perPerson > 0 && (
          <button type="button" className={styles.statPill} onClick={() => onOpenContext("plan")}>
            <Wallet size={13} />
            <span>{estimate.perPerson}</span>
            <span className={styles.statLabel}>{t("groupsMessenger.perPerson", "на чел.")}</span>
          </button>
        )}
        <button type="button" className={styles.statPill} onClick={() => onOpenContext("plan")}>
          <MapPin size={13} />
          <span className={styles.statLabel}>{t("groupsMessenger.onMap", "Карта")}</span>
        </button>
      </div>

      <div className={styles.chatArea}>
        <GroupChat
          groupId={tripId}
          currentUserId={user?.id ?? ""}
          isOpen
          onClose={() => {}}
          variant="inline"
          hideHeader
          messengerMode
          onRegisterSend={onRegisterAlisa}
          toolbarPortal={toolbarPortal}
        />
      </div>
    </div>
  );
}

export function GroupMessenger(props: GroupMessengerProps) {
  const { tripId } = props;

  if (!tripId) {
    return <MessengerEmpty onSwitchTrip={props.onSwitchTrip} showMobileTripSwitcher={props.showMobileTripSwitcher} />;
  }

  return <MessengerConnected {...props} tripId={tripId} />;
}
