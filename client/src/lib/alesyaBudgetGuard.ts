import type { Trip } from "@/store/tripsStore";
import { convertCurrency } from "@/lib/currencyRates";
import { tripDurationDaysFromTrip } from "@/lib/tripTravelDates";

export const ALESYA_BUDGET_MIN_BYN = 0;
export const ALESYA_BUDGET_MAX_BYN = 1_000_000;

export type AlesyaBudgetBreakdown = {
  currency: "BYN";
  totalBudgetByn: number;
  travelerCount: number;
  days: number;
  nights: number;
  transportByn: number;
  accommodationByn: number;
  foodByn: number;
  activitiesByn: number;
  reserveByn: number;
  totalEstimateByn: number;
  overBudgetByn: number;
  warnings: string[];
  allowedTransport: Array<"walk" | "public" | "train" | "bus" | "car">;
};

function travelerCount(trip: Trip): number {
  return Math.max(trip.members?.length ?? 0, trip.participantIds?.length ?? 0, 1);
}

function stopCount(trip: Trip): number {
  return Math.max(
    trip.route?.points?.length ?? 0,
    trip.routePoints?.length ?? 0,
    trip.creationState?.routePlanning?.selectedRouteStops?.length ?? 0,
    1
  );
}

function budgetByn(trip: Trip): number {
  const raw = trip.creationState?.budgetAmount ?? trip.totalBudget ?? 0;
  const currency = trip.creationState?.budgetCurrency ?? trip.currency ?? "BYN";
  const converted = convertCurrency(Number(raw) || 0, currency, "BYN");
  if (!Number.isFinite(converted)) return 0;
  return Math.min(ALESYA_BUDGET_MAX_BYN, Math.max(ALESYA_BUDGET_MIN_BYN, Math.round(converted)));
}

export function estimateAlesyaTripBudget(trip: Trip): AlesyaBudgetBreakdown {
  const totalBudgetByn = budgetByn(trip);
  const people = travelerCount(trip);
  const days = Math.max(1, tripDurationDaysFromTrip(trip));
  const nights = Math.max(0, days - 1);
  const points = stopCount(trip);
  const preferredTransport = (trip.creationState?.transport?.preferredTransport ?? "").toLowerCase();

  const walkingOnly = totalBudgetByn === 0;
  const transportByn = walkingOnly
    ? 0
    : preferredTransport === "car"
      ? Math.max(40, points * 22)
      : preferredTransport === "train" || preferredTransport === "bus"
        ? Math.max(18, points * 12) * people
        : Math.max(20, points * 10) * people;
  const accommodationByn = walkingOnly ? 0 : nights * people * 70;
  const foodByn = walkingOnly ? 0 : days * people * 28;
  const activitiesByn = walkingOnly
    ? 0
    : (trip.route?.points ?? []).reduce((sum, point) => sum + Number(point.estimatedCost ?? 0), 0);
  const reserveByn = walkingOnly ? 0 : Math.round((transportByn + accommodationByn + foodByn + activitiesByn) * 0.1);
  const totalEstimateByn = Math.round(transportByn + accommodationByn + foodByn + activitiesByn + reserveByn);
  const overBudgetByn = Math.max(0, totalEstimateByn - totalBudgetByn);

  const allowedTransport: AlesyaBudgetBreakdown["allowedTransport"] =
    totalBudgetByn === 0
      ? ["walk"]
      : totalBudgetByn < transportByn && preferredTransport === "car"
        ? ["walk", "public", "train", "bus"]
        : ["walk", "public", "train", "bus", "car"];

  const warnings: string[] = [];
  if (totalBudgetByn === 0) {
    warnings.push("Бюджет 0 BYN: только бесплатные прогулки, бесплатные места и без платного транспорта/отелей.");
  } else if (overBudgetByn > 0) {
    warnings.push(`Оценка выше бюджета примерно на ${overBudgetByn} BYN.`);
  }
  if (preferredTransport === "car" && !allowedTransport.includes("car")) {
    warnings.push("На топливо бюджета не хватает: лучше поезд/автобус или маршрут короче.");
  }
  if (nights > 0 && accommodationByn > totalBudgetByn * 0.45 && totalBudgetByn > 0) {
    warnings.push("Проживание съедает большую часть бюджета: лучше хостел/агроусадьба/меньше ночей.");
  }

  return {
    currency: "BYN",
    totalBudgetByn,
    travelerCount: people,
    days,
    nights,
    transportByn: Math.round(transportByn),
    accommodationByn: Math.round(accommodationByn),
    foodByn: Math.round(foodByn),
    activitiesByn: Math.round(activitiesByn),
    reserveByn,
    totalEstimateByn,
    overBudgetByn,
    warnings,
    allowedTransport,
  };
}

export function buildAlesyaBudgetPromptBlock(trip: Trip): string {
  const b = estimateAlesyaTripBudget(trip);
  const alloc = trip.creationState?.budgetAllocation;
  const lines = [
    "Budget guard:",
    `- Total user budget: ${b.totalBudgetByn} BYN (hard context, max UI cap ${ALESYA_BUDGET_MAX_BYN} BYN).`,
    `- Travelers/days/nights: ${b.travelerCount}/${b.days}/${b.nights}.`,
    `- Estimate: transport ${b.transportByn}, accommodation ${b.accommodationByn}, food ${b.foodByn}, activities ${b.activitiesByn}, reserve ${b.reserveByn}, total ${b.totalEstimateByn} BYN.`,
    `- Allowed transport: ${b.allowedTransport.join(", ")}.`,
    b.warnings.length ? `- Warnings: ${b.warnings.join(" ")}` : "- Warnings: none.",
    "- If over budget, warn and offer cheaper alternatives; do not silently ignore budget.",
  ];
  if (alloc) {
    lines.push(
      `- User's allocation preference (source of truth for distribution): transport ${alloc.transport}%, accommodation ${alloc.stay}%, food ${alloc.food}%, activities ${alloc.fun}%. Respect these ratios when suggesting cost distribution.`
    );
  }
  return lines.join("\n");
}
