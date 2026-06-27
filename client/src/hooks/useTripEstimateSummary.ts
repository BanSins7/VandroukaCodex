import type { Trip } from "@/store/tripsStore";

export interface TripEstimateSummary {
  total: number;
  perPerson: number;
  participantCount: number;
}

export function useTripEstimateSummary(trip: Trip | null): TripEstimateSummary {
  if (!trip) {
    return { total: 0, perPerson: 0, participantCount: 1 };
  }

  const participantCount = Math.max(1, trip.members?.length || trip.participantIds?.length || 1);
  const bookingTotal = (trip.bookings ?? []).reduce((sum, booking) => sum + Number(booking.amount || 0), 0);
  const routeBudget = typeof trip.route?.budget?.total === "number" ? trip.route.budget.total : 0;
  const total = Math.round(Number(trip.totalBudget || 0) || bookingTotal || routeBudget || 0);

  return {
    total,
    perPerson: total > 0 ? Math.round(total / participantCount) : 0,
    participantCount,
  };
}
