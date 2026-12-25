"use client";

import { useMemo } from "react";
import type { Trip } from "@/store/tripsStore";

export function useTripEstimateSummary(trip: Trip | null) {
  return useMemo(() => {
    if (!trip) {
      return { total: 0, perPerson: 0, pointCount: 0, participantCount: 1, hasData: false };
    }

    const routeBudget = trip.route?.budget ?? null;
    const participantCount = Math.max(1, trip.members?.length ?? 1);
    const pointCount = trip.route?.points?.length ?? trip.routePoints?.length ?? 0;

    const total = routeBudget?.total ?? trip.totalBudget ?? 0;
    const perPerson = participantCount > 0 ? Math.round(total / participantCount) : total;

    return {
      total,
      perPerson,
      pointCount,
      participantCount,
      hasData: total > 0 || pointCount > 0,
    };
  }, [trip]);
}
