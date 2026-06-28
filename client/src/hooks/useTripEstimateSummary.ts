import { useMemo } from "react";
import type { Trip } from "@/store/tripsStore";

export interface TripEstimateSummary {
  total: number;
  perPerson: number;
  participantCount: number;
}

export function useTripEstimateSummary(trip: Trip | null): TripEstimateSummary {
  return useMemo(() => {
    if (!trip) return { total: 0, perPerson: 0, participantCount: 0 };

    const transportTotal = Object.values(trip.memberTransportCosts ?? {}).reduce((s, c) => s + c, 0);
    const total = trip.totalBudget + transportTotal;
    const participantCount = Math.max(trip.members?.length ?? 1, 1);
    const perPerson = Math.round(total / participantCount);

    return { total, perPerson, participantCount };
  }, [trip]);
}
