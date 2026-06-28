"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  MapPin,
  Receipt,
  Route,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { GroupManagement } from "@/components/GroupManagement";
import { TripChecklist } from "@/components/TripChecklist";
import { SmartTips, useSmartTips } from "@/components/SmartTips";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useTripsStore } from "@/store/tripsStore";
import { useTripEstimateSummary } from "@/hooks/useTripEstimateSummary";
import { getTripProgress, type TripProgressStep } from "@/lib/groupTripProgress";
import { formatDisplayDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import styles from "./GroupContextPanel.module.scss";

export type ContextTab = "plan" | "group" | "booking";

const TABS: { key: ContextTab; icon: typeof Route; labelKey: string; fallback: string }[] = [
  { key: "plan", icon: Route, labelKey: "groupsMessenger.tabPlan", fallback: "План" },
  { key: "group", icon: Users, labelKey: "groupsMessenger.tabGroup", fallback: "Группа" },
  { key: "booking", icon: BookOpen, labelKey: "groupsMessenger.tabBooking", fallback: "Бронь" },
];

const PROGRESS_STEPS: { key: TripProgressStep; icon: typeof Route; labelKey: string; fallback: string }[] = [
  { key: "invite", icon: Users, labelKey: "groupsMessenger.stepInvite", fallback: "Пригласить" },
  { key: "places", icon: MapPin, labelKey: "groupsMessenger.stepPlaces", fallback: "Места" },
  { key: "route", icon: Route, labelKey: "groupsMessenger.stepRoute", fallback: "Маршрут" },
  { key: "budget", icon: Receipt, labelKey: "groupsMessenger.stepBudget", fallback: "Смета" },
  { key: "book", icon: Calendar, labelKey: "groupsMessenger.stepBook", fallback: "Бронь" },
];

interface GroupContextPanelProps {
  tripId: string | null;
  activeTab: ContextTab;
  onTabChange: (tab: ContextTab) => void;
  inviteOpen: boolean;
  onInviteOpenChange: (open: boolean) => void;
  onClose?: () => void;
  onAskAlisa?: (prompt: string) => void;
  variant?: "sidebar" | "sheet";
}

export function GroupContextPanel({
  tripId,
  activeTab,
  onTabChange,
  inviteOpen,
  onInviteOpenChange,
  onClose,
  onAskAlisa,
  variant = "sidebar",
}: GroupContextPanelProps) {
  const { t } = useTranslation();
  const { trips } = useTripsStore();
  const trip = trips.find((tr) => tr.id === tripId) ?? null;
  const estimate = useTripEstimateSummary(trip);
  const progress = useMemo(() => getTripProgress(trip), [trip]);
  const smartTips = useSmartTips(trip, progress, estimate);

  const routePoints = useMemo(() => {
    if (!trip) return [];
    if (trip.route?.points?.length) return trip.route.points;
    return trip.routePoints.map((p) => ({
      name: p.name,
      estimatedTime: p.estimatedTime,
    }));
  }, [trip]);

  const activePolls = useMemo(
    () => (trip?.groupMessages ?? []).filter((m) => m.type === "poll" && m.poll),
    [trip?.groupMessages]
  );

  const aiQuickActions = (t("groupsMessenger.aiQuickActions", {
    returnObjects: true,
    defaultValue: ["Оптимизировать маршрут", "Учесть диеты", "Разбить бюджет"],
  }) as string[]) ?? [];

  if (!trip) {
    return (
      <aside className={cn(styles.panel, variant === "sheet" && styles.sheet)}>
        <div className={styles.empty}>{t("groupsMessenger.noTripTitle", "Выберите группу")}</div>
      </aside>
    );
  }

  return (
    <aside
      className={cn(styles.panel, variant === "sheet" && styles.sheet)}
      aria-label={t("groupsMessenger.contextPanel", "План поездки")}
    >
      <div className={styles.panelHeader}>
        <h2>{t("groupsMessenger.contextPanel", "План поездки")}</h2>
        {onClose && (
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t("common.close", "Закрыть")}>
            <X size={18} />
          </button>
        )}
      </div>

      <div className={styles.tabs} role="tablist">
        {TABS.map(({ key, icon: Icon, labelKey, fallback }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={cn(styles.tab, activeTab === key && styles.tabActive)}
            onClick={() => onTabChange(key)}
          >
            <Icon size={14} />
            <span>{t(labelKey, fallback)}</span>
          </button>
        ))}
      </div>

      <div className={styles.content} role="tabpanel">
        {activeTab === "plan" && (
          <div className={styles.section}>
            {/* Умные подсказки */}
            {smartTips.length > 0 && (
              <SmartTips tips={smartTips} className={styles.smartTips} />
            )}

            <div className={styles.progressBlock}>
              <div className={styles.progressHeader}>
                <span>{t("groupsMessenger.progressTitle", "Прогресс")}</span>
                <strong>{progress.percent}%</strong>
              </div>
              <ProgressBar value={progress.percent} className={styles.progressBar} size="lg" />
              <div className={styles.progressSteps}>
                {PROGRESS_STEPS.map(({ key, icon: Icon, labelKey, fallback }) => (
                  <span
                    key={key}
                    className={cn(
                      styles.progressStep,
                      progress.steps[key] && styles.progressStepDone,
                      progress.currentStep === key && !progress.steps[key] && styles.progressStepCurrent
                    )}
                    title={t(labelKey, fallback)}
                  >
                    <Icon size={12} />
                    <span>{t(labelKey, fallback)}</span>
                  </span>
                ))}
              </div>
            </div>

            {onAskAlisa && (
              <div className={styles.alisaCard}>
                <div className={styles.alisaHeader}>
                  <div className={styles.alisaIcon}>
                    <Bot size={16} />
                  </div>
                  <div className={styles.alisaInfo}>
                    <strong>{t("groupsMessenger.alisaTitle", "Алиса в группе")}</strong>
                    <p>{t("groupsMessenger.alisaSub", "Соберёт маршрут с учётом предпочтений всех")}</p>
                  </div>
                </div>
                <div className={styles.alisaActions}>
                  {aiQuickActions.map((action) => (
                    <button key={action} type="button" onClick={() => onAskAlisa(action)}>
                      <Sparkles size={12} />
                      {action}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={styles.alisaMore}
                  onClick={() => onAskAlisa(t("groupsMessenger.alisaHelp", "Помоги спланировать поездку"))}
                >
                  <ArrowRight size={14} />
                  {t("groupsMessenger.alisaHelp", "Помоги спланировать поездку")}
                </button>
              </div>
            )}

            <div className={styles.planGrid}>
              <div className={styles.planCard}>
                <div className={styles.planCardHead}>
                  <Route size={14} />
                  <span>{t("groupsMessenger.tabRoute", "Маршрут")}</span>
                </div>
                <div className={styles.planCardStat}>
                  <strong>{routePoints.length}</strong>
                  <span>{t("groupsMessenger.routePoints", "точек")}</span>
                </div>
                {trip.route?.totalDuration && (
                  <p className={styles.planCardMeta}>{trip.route.totalDuration}</p>
                )}
                {routePoints.length > 0 && (
                  <Link href="/dashboard/map" className={styles.planCardLink}>
                    <MapPin size={12} />
                    {t("groupsMessenger.viewOnMap", "На карте")}
                  </Link>
                )}
              </div>
              <div className={styles.planCard}>
                <div className={styles.planCardHead}>
                  <Receipt size={14} />
                  <span>{t("groupsMessenger.tabEstimate", "Смета")}</span>
                </div>
                <div className={styles.planCardStat}>
                  <strong>{estimate.total > 0 ? `${estimate.total}` : "—"}</strong>
                  <span>BYN</span>
                </div>
                {estimate.total > 0 && (
                  <p className={styles.planCardMeta}>
                    {t("groupsMessenger.perPerson", "На человека")}: {estimate.perPerson} BYN
                  </p>
                )}
                {estimate.total > 0 && (
                  <Link href="/dashboard/estimates" className={styles.planCardLink}>
                    <ArrowRight size={12} />
                    {t("groupsMessenger.details", "Детали")}
                  </Link>
                )}
              </div>
            </div>

            {routePoints.length > 0 ? (
              <ol className={styles.pointList}>
                {routePoints.slice(0, 6).map((point, idx) => (
                  <li key={`${point.name}-${idx}`}>
                    <span className={styles.pointIndex}>{idx + 1}</span>
                    <div>
                      <strong>{point.name}</strong>
                      {"estimatedTime" in point && point.estimatedTime && (
                        <span className={styles.pointMeta}>{point.estimatedTime}</span>
                      )}
                    </div>
                  </li>
                ))}
                {routePoints.length > 6 && (
                  <li className={styles.pointMore}>
                    +{routePoints.length - 6} {t("groupsMessenger.morePoints", "ещё")}
                  </li>
                )}
              </ol>
            ) : (
              <p className={styles.hint}>{t("groupsMessenger.noRoute", "Добавьте места в чате или планировщике")}</p>
            )}

            {activePolls.length > 0 && (
              <div className={styles.pollBlock}>
                <h3>{t("groupsMessenger.activePolls", "Голосования")}</h3>
                <ul>
                  {activePolls.map((m) => (
                    <li key={m.id}>{m.poll?.question}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className={styles.ctaRow}>
              <Link href="/dashboard/planner" className={styles.cta}>
                {t("groupsMessenger.openPlanner", "Планировщик")}
              </Link>
              <Link href="/dashboard/map" className={styles.ctaOutline}>
                <MapPin size={14} />
                {t("groupsMessenger.onMap", "Карта")}
              </Link>
              <Link href="/dashboard/estimates" className={styles.ctaOutline}>
                <Receipt size={14} />
                {t("groupsMessenger.fullEstimate", "Полная смета")}
              </Link>
            </div>
          </div>
        )}

        {activeTab === "group" && (
          <div className={styles.section}>
            <div className={cn(styles.embeddedManagement, styles.groupSection)}>
              <GroupManagement
                groupId={trip.id}
                groupName={trip.name}
                layout="embedded"
                showHeader={false}
                activeTab="members"
                showInvitePanel={inviteOpen}
                onInvitePanelChange={onInviteOpenChange}
              />
            </div>

            <div className={styles.checklistSection}>
              <div className={styles.checklistHeader}>
                <CheckSquare size={14} />
                <h3>{t("groupsMessenger.tabChecklist", "Чек-лист")}</h3>
              </div>
              <TripChecklist tripId={trip.id} members={trip.members ?? []} />
            </div>
          </div>
        )}

        {activeTab === "booking" && (
          <div className={styles.section}>
            <div className={styles.bookingCard}>
              <h3>{trip.route?.destination ?? trip.name}</h3>
              <p>
                {trip.startDate && trip.endDate
                  ? `${trip.startDate} — ${trip.endDate}`
                  : t("groupsMessenger.bookingHint", "Забронируйте жильё и билеты для группы")}
              </p>
              {estimate.participantCount > 1 && (
                <span className={styles.bookingMeta}>
                  {t("groupsMessenger.participants", "Участников")}: {estimate.participantCount}
                </span>
              )}
            </div>
            {!trip.startDate && (
              <p className={styles.hint}>{t("groupsMessenger.bookingDatesHint", "Укажите даты в деталях группы")}</p>
            )}
            <Link href="/dashboard/booking" className={styles.cta}>
              {t("groupsMessenger.openBooking", "Перейти к бронированию")}
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}
