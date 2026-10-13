"use client";

import { useCallback, useMemo, type RefObject } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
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
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import styles from "./GroupContextPanel.module.scss";

export type ContextTab = "plan" | "group";

const TABS: { key: ContextTab; icon: typeof Route; labelKey: string }[] = [
  { key: "plan", icon: Route, labelKey: "groupsMessenger.tabPlan" },
  { key: "group", icon: Users, labelKey: "groupsMessenger.tabGroup" },
];

const PROGRESS_STEPS: { key: TripProgressStep; icon: typeof Route; labelKey: string }[] = [
  { key: "invite", icon: Users, labelKey: "groupsMessenger.stepInvite" },
  { key: "places", icon: MapPin, labelKey: "groupsMessenger.stepPlaces" },
  { key: "route", icon: Route, labelKey: "groupsMessenger.stepRoute" },
  { key: "budget", icon: Receipt, labelKey: "groupsMessenger.stepBudget" },
  { key: "book", icon: Calendar, labelKey: "groupsMessenger.stepBook" },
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
  overlayRef?: RefObject<HTMLElement | null>;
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
  overlayRef,
}: GroupContextPanelProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "/") ?? DEFAULT_LOCALE;
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId) ?? null);
  const estimate = useTripEstimateSummary(trip);
  const progress = useMemo(() => getTripProgress(trip), [trip]);
  const tripHref = useCallback(
    (section: "route" | "budget" | "calendar" | "settings") =>
      withLocale(`/dashboard/trip/${tripId ?? ""}/${section}`, locale),
    [locale, tripId]
  );
  const smartTipActions = useMemo(
    () => ({
      onPreferences: () => onTabChange("group"),
      onDates: () => router.push(tripHref("settings")),
      onOptimize: onAskAlisa ? () => onAskAlisa(t("smartTips.optimizePrompt")) : undefined,
      onBudget: () => router.push(tripHref("budget")),
      onCalendar: () => router.push(tripHref("calendar")),
    }),
    [onAskAlisa, onTabChange, router, t, tripHref]
  );
  const smartTips = useSmartTips(trip, progress, estimate, smartTipActions);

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
  }) as string[]) ?? [];

  if (!trip) {
    return (
      <aside ref={variant === "sheet" ? overlayRef : undefined} role={variant === "sheet" ? "dialog" : undefined} aria-modal={variant === "sheet" ? true : undefined} aria-label={t("groupsMessenger.contextPanel")} tabIndex={variant === "sheet" ? -1 : undefined} className={cn(styles.panel, variant === "sheet" && styles.sheet)}>
        <div className={styles.empty}>{t("groupsMessenger.noTripTitle")}</div>
      </aside>
    );
  }

  return (
    <aside
      ref={variant === "sheet" ? overlayRef : undefined}
      role={variant === "sheet" ? "dialog" : undefined}
      aria-modal={variant === "sheet" ? true : undefined}
      tabIndex={variant === "sheet" ? -1 : undefined}
      className={cn(styles.panel, variant === "sheet" && styles.sheet)}
      aria-label={t("groupsMessenger.contextPanel")}
    >
      <div className={styles.panelHeader}>
        <h2>{t("groupsMessenger.contextPanel")}</h2>
        {onClose && (
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t("common.close")}>
            <X size={18} />
          </button>
        )}
      </div>

      <div className={styles.tabs} role="tablist">
        {TABS.map(({ key, icon: Icon, labelKey }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={cn(styles.tab, activeTab === key && styles.tabActive)}
            onClick={() => onTabChange(key)}
          >
            <Icon size={14} />
            <span>{t(labelKey)}</span>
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
                <span>{t("groupsMessenger.progressTitle")}</span>
                <strong>{progress.percent}%</strong>
              </div>
              <ProgressBar value={progress.percent} className={styles.progressBar} size="lg" />
              <div className={styles.progressSteps}>
                {PROGRESS_STEPS.map(({ key, icon: Icon, labelKey }) => (
                  <span
                    key={key}
                    className={cn(
                      styles.progressStep,
                      progress.steps[key] && styles.progressStepDone,
                      progress.currentStep === key && !progress.steps[key] && styles.progressStepCurrent
                    )}
                    title={t(labelKey)}
                  >
                    <Icon size={12} />
                    <span>{t(labelKey)}</span>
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
                    <strong>{t("groupsMessenger.alisaTitle")}</strong>
                    <p>{t("groupsMessenger.alisaSub")}</p>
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
                  onClick={() => onAskAlisa(t("groupsMessenger.alisaHelp"))}
                >
                  <ArrowRight size={14} />
                  {t("groupsMessenger.alisaHelp")}
                </button>
              </div>
            )}

            <div className={styles.planGrid}>
              <div className={styles.planCard}>
                <div className={styles.planCardHead}>
                  <Route size={14} />
                  <span>{t("groupsMessenger.tabRoute")}</span>
                </div>
                <div className={styles.planCardStat}>
                  <strong>{routePoints.length}</strong>
                  <span>{t("groupsMessenger.routePoints")}</span>
                </div>
                {trip.route?.totalDuration && (
                  <p className={styles.planCardMeta}>{trip.route.totalDuration}</p>
                )}
                {routePoints.length > 0 && (
                  <Link href={tripHref("route")} className={styles.planCardLink}>
                    <MapPin size={12} />
                    {t("groupsMessenger.viewOnMap")}
                  </Link>
                )}
              </div>
              <div className={styles.planCard}>
                <div className={styles.planCardHead}>
                  <Receipt size={14} />
                  <span>{t("groupsMessenger.tabEstimate")}</span>
                </div>
                <div className={styles.planCardStat}>
                  <strong>{estimate.total > 0 ? `${estimate.total}` : "—"}</strong>
                  <span>BYN</span>
                </div>
                {estimate.total > 0 && (
                  <p className={styles.planCardMeta}>
                    {t("groupsMessenger.perPerson")}: {estimate.perPerson} BYN
                  </p>
                )}
                {estimate.total > 0 && (
                  <Link href={tripHref("budget")} className={styles.planCardLink}>
                    <ArrowRight size={12} />
                    {t("groupsMessenger.details")}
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
                    +{routePoints.length - 6} {t("groupsMessenger.morePoints")}
                  </li>
                )}
              </ol>
            ) : (
              <p className={styles.hint}>{t("groupsMessenger.noRoute")}</p>
            )}

            {activePolls.length > 0 && (
              <div className={styles.pollBlock}>
                <h3>{t("groupsMessenger.activePolls")}</h3>
                <ul>
                  {activePolls.map((m) => (
                    <li key={m.id}>{m.poll?.question}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className={styles.ctaRow}>
              <Link href={withLocale("/dashboard/planner", locale)} className={styles.cta}>
                {t("groupsMessenger.openPlanner")}
              </Link>
              <Link href={tripHref("route")} className={styles.ctaOutline}>
                <MapPin size={14} />
                {t("groupsMessenger.onMap")}
              </Link>
              <Link href={tripHref("budget")} className={styles.ctaOutline}>
                <Receipt size={14} />
                {t("groupsMessenger.fullEstimate")}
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
                <h3>{t("groupsMessenger.tabChecklist")}</h3>
              </div>
              <TripChecklist tripId={trip.id} members={trip.members ?? []} />
            </div>
          </div>
        )}

      </div>
    </aside>
  );
}
