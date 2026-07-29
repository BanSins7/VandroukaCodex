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
  return keys.map((key) => {
    const limit = Math.floor((totalBudget * allocation[key]) / 100);
    return {
      id: ALLOCATION_TO_CATEGORY[key],
      limit: Math.max(0, limit),
      spent: 0,
    };
  });
}
