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
              aria-label={t("common.dismiss", "Закрыть")}
            >
              <X size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// Хук для генерации умных подсказок на основе состояния поездки
export function useSmartTips(trip: any, progress: any, estimate: any) {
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
        title: t("smartTips.prefsTitle", "Предпочтения участников"),
        description: t(
          "smartTips.prefsDesc",
          "{{count}} участник(ов) не указали предпочтения",
          { count: membersWithoutPrefs }
        ),
        action: {
          label: t("smartTips.fillPrefs", "Заполнить"),
          onClick: () => {
            // TODO: открыть панель предпочтений
          },
        },
      });
    }

    // Подсказка если нет дат
    if (!trip.startDate || !trip.endDate) {
      result.push({
        id: "dates",
        type: "warning",
        title: t("smartTips.datesTitle", "Даты поездки"),
        description: t(
          "smartTips.datesDesc",
          "Укажите даты поездки для бронирования жилья и билетов"
        ),
        action: {
          label: t("smartTips.setDates", "Указать даты"),
          onClick: () => {
            // TODO: открыть редактирование дат
          },
        },
      });
    }

    // Подсказка если маршрут не оптимизирован
    const pointCount = trip.route?.points?.length ?? trip.routePoints?.length ?? 0;
    if (pointCount >= 3 && progress.currentStep === "route") {
      result.push({
        id: "optimize",
        type: "ai",
        title: t("smartTips.optimizeTitle", "Алиса может помочь"),
        description: t(
          "smartTips.optimizeDesc",
          "Маршрут можно оптимизировать с учётом предпочтений всех участников"
        ),
        action: {
          label: t("smartTips.askAlisa", "Спросить Алису"),
          onClick: () => {
            // TODO: отправить запрос Алисе
          },
        },
      });
    }

    // Подсказка если бюджет не заполнен
    if (pointCount > 0 && estimate.total === 0) {
      result.push({
        id: "budget",
        type: "info",
        title: t("smartTips.budgetTitle", "Смета поездки"),
        description: t(
          "smartTips.budgetDesc",
          "Добавьте цены для мест, чтобы рассчитать общий бюджет"
        ),
        action: {
          label: t("smartTips.addPrices", "Добавить цены"),
          onClick: () => {
            // TODO: открыть смету
          },
        },
      });
    }

    // Подсказка если все готово
    if (progress.percent === 100) {
      result.push({
        id: "ready",
        type: "success",
        title: t("smartTips.readyTitle", "Поездка готова!"),
        description: t(
          "smartTips.readyDesc",
          "Все этапы завершены. Можно бронировать жильё и билеты."
        ),
        action: {
          label: t("smartTips.startBooking", "Начать бронирование"),
          onClick: () => {
            // TODO: перейти к бронированию
          },
        },
      });
    }

    return result.slice(0, 3); // Показываем не более 3 подсказок
  }, [trip, progress, estimate, t, i18n.language]);

  return tips;
}
