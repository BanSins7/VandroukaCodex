import type { TripCreationState } from "@/types/tripCreationState";

const ALLOCATION_TO_CATEGORY: Record<keyof TripCreationState["budgetAllocation"], string> = {
  transport: "transport",
  stay: "accommodation",
  food: "food",
  fun: "activities",
};

export function categoryLimitsFromAllocation(
  totalBudget: number,
  allocation: TripCreationState["budgetAllocation"]
): Array<{ id: string; limit: number; spent: number }> {
  if (totalBudget <= 0) return [];

  const keys = Object.keys(ALLOCATION_TO_CATEGORY) as Array<keyof typeof ALLOCATION_TO_CATEGORY>;
  let assigned = 0;

  return keys.map((key, index) => {
    const isLast = index === keys.length - 1;
    const limit = isLast
      ? totalBudget - assigned
      : Math.floor((totalBudget * allocation[key]) / 100);
    assigned += limit;
    return {
      id: ALLOCATION_TO_CATEGORY[key],
      limit: Math.max(0, limit),
      spent: 0,
    };
  });
}
