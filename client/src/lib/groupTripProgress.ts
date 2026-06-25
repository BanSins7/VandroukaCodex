import type { Trip } from "@/store/tripsStore";

export type TripProgressStep = "invite" | "places" | "route" | "budget" | "book";

export interface TripProgress {
  steps: Record<TripProgressStep, boolean>;
  completedCount: number;
  totalSteps: number;
  percent: number;
  currentStep: TripProgressStep;
}

const STEP_ORDER: TripProgressStep[] = ["invite", "places", "route", "budget", "book"];

export function getTripProgress(trip: Trip | null): TripProgress {
  const empty: TripProgress = {
    steps: { invite: false, places: false, route: false, budget: false, book: false },
    completedCount: 0,
    totalSteps: STEP_ORDER.length,
    percent: 0,
    currentStep: "invite",
  };

  if (!trip) return empty;

  const memberCount = trip.members?.length ?? 0;
  const pointCount = trip.route?.points?.length ?? trip.routePoints?.length ?? 0;
  const budget = trip.route?.budget?.total ?? trip.totalBudget ?? 0;
  const hasDates = Boolean(trip.startDate && trip.endDate);

  const steps: Record<TripProgressStep, boolean> = {
    invite: memberCount > 0,
    places: pointCount > 0,
    route: pointCount >= 2,
    budget: budget > 0,
    book: hasDates,
  };

  const completedCount = STEP_ORDER.filter((s) => steps[s]).length;
  const currentStep = STEP_ORDER.find((s) => !steps[s]) ?? "book";

  return {
    steps,
    completedCount,
    totalSteps: STEP_ORDER.length,
    percent: Math.round((completedCount / STEP_ORDER.length) * 100),
    currentStep,
  };
}

export function getLastChatPreview(trip: Trip): string | null {
  const messages = trip.groupMessages ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.type === "poll" && m.poll?.question) return `📊 ${m.poll.question}`;
    if (m.type === "ai") return m.text?.slice(0, 60) ?? null;
    if (m.text?.trim()) return m.text.trim().slice(0, 72);
  }
  return null;
}
