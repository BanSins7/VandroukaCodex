"use client";

import { useMemo } from "react";
import { Bot, Check, ChevronRight, Lightbulb, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import styles from "./SmartTips.module.scss";

export interface SmartTip {
  id: string;
  type: "info" | "warning" | "success" | "ai";
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  onDismiss?: () => void;
}

interface SmartTipsProps {
  tips: SmartTip[];
  className?: string;
  compact?: boolean;
}

export function SmartTips({ tips, className, compact = false }: SmartTipsProps) {
  const { t } = useTranslation();

  if (tips.length === 0) return null;

  return (
    <div className={cn(styles.container, compact && styles.compact, className)}>
      {tips.map((tip, index) => (
        <div
          key={tip.id}
          className={cn(styles.tip, styles[tip.type])}
          style={{ animationDelay: `${index * 100}ms` }}
        >
          <div className={styles.tipIcon}>
            {tip.type === "ai" ? (
              <Bot size={16} />
            ) : tip.type === "success" ? (
              <Check size={16} />
            ) : (
              <Lightbulb size={16} />
            )}
          </div>
          <div className={styles.tipContent}>
            <div className={styles.tipTitle}>{tip.title}</div>
            <div className={styles.tipDescription}>{tip.description}</div>
            {tip.action && (
              <button
                type="button"
                className={styles.tipAction}
                onClick={tip.action.onClick}
              >
                {tip.action.label}
                <ChevronRight size={14} />
              </button>
            )}
          </div>
          {tip.onDismiss && (
            <button
              type="button"
              className={styles.tipDismiss}
              onClick={tip.onDismiss}
              aria-label={t("common.dismiss")}
            >
              <X size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

interface SmartTipActions {
  onPreferences?: () => void;
  onDates?: () => void;
  onOptimize?: () => void;
  onBudget?: () => void;
  onCalendar?: () => void;
}

// Хук для генерации умных подсказок на основе состояния поездки
export function useSmartTips(
  trip: any,
  progress: any,
  estimate: any,
  actions: SmartTipActions = {}
) {
  const { t, i18n } = useTranslation();

  const tips = useMemo((): SmartTip[] => {
    if (!trip) return [];

    const result: SmartTip[] = [];

    // Подсказка для незаполненных предпочтений
    const memberCount = trip.members?.length ?? 0;
    const membersWithoutPrefs = trip.members?.filter(
      (m: any) => !m.preferences || !m.preferences.dietaryRestrictions
    ).length ?? 0;

    if (memberCount > 0 && membersWithoutPrefs > 0) {
      result.push({
        id: "prefs",
        type: "info",
        title: t("smartTips.prefsTitle"),
        description: t(
          "smartTips.prefsDesc", { count: membersWithoutPrefs }
        ),
        action: actions.onPreferences
          ? { label: t("smartTips.fillPrefs"), onClick: actions.onPreferences }
          : undefined,
      });
    }

    // Подсказка если нет дат
    if (!trip.startDate || !trip.endDate) {
      result.push({
        id: "dates",
        type: "warning",
        title: t("smartTips.datesTitle"),
        description: t(
          "smartTips.datesDesc"
        ),
        action: actions.onDates
          ? { label: t("smartTips.setDates"), onClick: actions.onDates }
          : undefined,
      });
    }

    // Подсказка если маршрут не оптимизирован
    const pointCount = trip.route?.points?.length ?? trip.routePoints?.length ?? 0;
    if (pointCount >= 3 && progress.currentStep === "route") {
      result.push({
        id: "optimize",
        type: "ai",
        title: t("smartTips.optimizeTitle"),
        description: t(
          "smartTips.optimizeDesc"
        ),
        action: actions.onOptimize
          ? { label: t("smartTips.askAlisa"), onClick: actions.onOptimize }
          : undefined,
      });
    }

    // Подсказка если бюджет не заполнен
    if (pointCount > 0 && estimate.total === 0) {
      result.push({
        id: "budget",
        type: "info",
        title: t("smartTips.budgetTitle"),
        description: t(
          "smartTips.budgetDesc"
        ),
        action: actions.onBudget
          ? { label: t("smartTips.addPrices"), onClick: actions.onBudget }
          : undefined,
      });
    }

    // Подсказка если все готово
    if (progress.percent === 100) {
      result.push({
        id: "ready",
        type: "success",
        title: t("smartTips.readyTitle"),
        description: t(
          "smartTips.readyDesc"
        ),
        action: actions.onCalendar
          ? { label: t("tripWorkspace.nav.calendar"), onClick: actions.onCalendar }
          : undefined,
      });
    }

    return result.slice(0, 3); // Показываем не более 3 подсказок
  }, [trip, progress, estimate, actions, t, i18n.language]);

  return tips;
}
