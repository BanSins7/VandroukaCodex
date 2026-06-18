"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import styles from "./OnboardingTour.module.scss";

export const ONBOARDING_DONE_KEY = "vandrouka.onboarding.done";

interface TourStep {
  id: string;
  target: string;
  titleKey: string;
  bodyKey: string;
  fallbackTitle: string;
  fallbackBody: string;
}

const STEPS: TourStep[] = [
  {
    id: "switcher",
    target: "trip-switcher",
    titleKey: "tour.switcherTitle",
    bodyKey: "tour.switcherBody",
    fallbackTitle: "Ваши поездки",
    fallbackBody: "Здесь переключаетесь между путешествиями. Нажмите «Новая», чтобы начать с чистого листа.",
  },
  {
    id: "composer",
    target: "chat-composer",
    titleKey: "tour.composerTitle",
    bodyKey: "tour.composerBody",
    fallbackTitle: "Расскажите AI-гиду",
    fallbackBody: "Опишите поездку: куда едете, на сколько дней, какой бюджет — AI-гид соберёт маршрут.",
  },
  {
    id: "chips",
    target: "chat-chips",
    titleKey: "tour.chipsTitle",
    bodyKey: "tour.chipsBody",
    fallbackTitle: "Быстрые подсказки",
    fallbackBody: "Чипы помогают быстро добавить бюджет, дни, интересы и другие детали в ваше сообщение.",
  },
  {
    id: "planner",
    target: "sidebar-planner",
    titleKey: "tour.plannerTitle",
    bodyKey: "tour.plannerBody",
    fallbackTitle: "Планировщик",
    fallbackBody: "Каталог достопримечательностей с фильтрами по городам и категориям.",
  },
  {
    id: "map",
    target: "sidebar-map",
    titleKey: "tour.mapTitle",
    bodyKey: "tour.mapBody",
    fallbackTitle: "Карта",
    fallbackBody: "Маршрут на карте с точками, временем и расстояниями между ними.",
  },
  {
    id: "estimates",
    target: "sidebar-estimates",
    titleKey: "tour.estimatesTitle",
    bodyKey: "tour.estimatesBody",
    fallbackTitle: "Смета",
    fallbackBody: "Бюджет поездки с разбивкой по категориям и расходам участников.",
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OnboardingTourProps {
  open: boolean;
  onClose: () => void;
}

const PADDING = 8;
const TOOLTIP_GAP = 14;
const TOOLTIP_MAX_WIDTH = 340;
const TOOLTIP_ESTIMATED_HEIGHT = 240;

function isElementVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  if (el.offsetParent === null && el.style.position !== "fixed") return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
  return true;
}

function computeTooltipPosition(rect: Rect): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const tooltipWidth = Math.min(TOOLTIP_MAX_WIDTH, vw - 32);

  const spaceBelow = vh - (rect.top + rect.height);
  const spaceAbove = rect.top;

  let top: number;
  if (spaceBelow >= TOOLTIP_ESTIMATED_HEIGHT + TOOLTIP_GAP) {
    top = rect.top + rect.height + TOOLTIP_GAP;
  } else if (spaceAbove >= TOOLTIP_ESTIMATED_HEIGHT + TOOLTIP_GAP) {
    top = rect.top - TOOLTIP_ESTIMATED_HEIGHT - TOOLTIP_GAP;
  } else {
    top = Math.max(16, (vh - TOOLTIP_ESTIMATED_HEIGHT) / 2);
  }

  let left = rect.left + rect.width / 2 - tooltipWidth / 2;
  left = Math.max(16, Math.min(left, vw - tooltipWidth - 16));

  return { top, left };
}

export function OnboardingTour({ open, onClose }: OnboardingTourProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  // On mobile some steps point at hidden sidebar items — skip them automatically.
  const visibleSteps = useMemo(() => {
    if (!mounted) return STEPS;
    return STEPS.filter((step) => {
      const el = document.querySelector(`[data-tour-id="${step.target}"]`) as HTMLElement | null;
      return el ? isElementVisible(el) : true; // keep steps where element doesn't exist yet (might render later)
    });
  // recompute whenever open changes (layout may differ)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, open]);

  const effectiveSteps = visibleSteps.length > 0 ? visibleSteps : STEPS;
  const safeIndex = Math.min(index, effectiveSteps.length - 1);
  const currentEffectiveStep = effectiveSteps[safeIndex] ?? effectiveSteps[0];
  const isLast = safeIndex === effectiveSteps.length - 1;

  const measureTarget = useCallback(() => {
    if (!currentEffectiveStep) return;
    const el = document.querySelector(`[data-tour-id="${currentEffectiveStep.target}"]`) as HTMLElement | null;
    if (!el || !isElementVisible(el)) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({
      top: r.top - PADDING,
      left: r.left - PADDING,
      width: r.width + PADDING * 2,
      height: r.height + PADDING * 2,
    });
    el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }, [currentEffectiveStep]);

  useLayoutEffect(() => {
    if (!open) return;
    measureTarget();
  }, [open, measureTarget]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => measureTarget();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    const tid = window.setInterval(measureTarget, 400);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
      window.clearInterval(tid);
    };
  }, [open, measureTarget]);

  const finish = (skipped: boolean) => {
    try { localStorage.setItem(ONBOARDING_DONE_KEY, "1"); } catch { /* noop */ }
    onClose();
    void skipped;
  };

  const handleNext = () => {
    if (isLast) finish(false);
    else setIndex((i) => Math.min(effectiveSteps.length - 1, i + 1));
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); finish(true); }
      else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); handleNext(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index, isLast]);

  const tooltipPos = useMemo(() => {
    if (!rect) return { top: 16, left: 16 };
    return computeTooltipPosition(rect);
  }, [rect]);

  if (!open || !mounted || typeof document === "undefined") return null;

  const ui = (
    <div className={styles.root} aria-modal="true" role="dialog">
      {rect && (
        <div
          className={styles.spotlight}
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}

      <div
        className={styles.tooltip}
        style={{
          top: rect ? tooltipPos.top : "50%",
          left: rect ? tooltipPos.left : "50%",
          transform: rect ? undefined : "translate(-50%, -50%)",
        }}
      >
        <div className={styles.header}>
          <span className={styles.stepNum}>
            {safeIndex + 1} / {effectiveSteps.length}
          </span>
          <h3 className={styles.title}>{t(currentEffectiveStep.titleKey, currentEffectiveStep.fallbackTitle)}</h3>
        </div>
        <p className={styles.body}>{t(currentEffectiveStep.bodyKey, currentEffectiveStep.fallbackBody)}</p>

        <div className={styles.progress} aria-hidden="true">
          {effectiveSteps.map((s, i) => (
            <span
              key={s.id}
              className={cn(styles.dot, i === safeIndex && styles.dotActive)}
            />
          ))}
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.skipBtn} onClick={() => finish(true)}>
            {t("tour.skip", "Пропустить")}
          </button>
          <button type="button" className={styles.nextBtn} onClick={handleNext}>
            {isLast ? t("tour.done", "Готово") : t("tour.next", "Далее")}
            {!isLast && <ChevronRight size={14} />}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(ui, document.body);
}

export function useOnboardingControls() {
  const [open, setOpen] = useState(false);

  const start = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const isDone = useCallback(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem(ONBOARDING_DONE_KEY) === "1";
  }, []);

  const reset = useCallback(() => {
    try { localStorage.removeItem(ONBOARDING_DONE_KEY); } catch { /* noop */ }
    setOpen(true);
  }, []);

  return { open, start, close, isDone, reset };
}
