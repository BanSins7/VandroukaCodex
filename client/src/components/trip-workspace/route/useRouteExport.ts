/** Saving the route as PDF and Excel. */
import { useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/apiClient";
import { formatDisplayDate } from "@/lib/dateUtils";
import { exportTripRoutePlanToExcel, exportTripRoutePlanToPDF, type TripRoutePlanExport } from "@/lib/pdfExport";
import { showToast } from "@/lib/toast";
import type { TripRouteData } from "./useTripRouteData";

export function useRouteExport(route: TripRouteData, mapPanelRef: RefObject<HTMLElement | null>) {
  const { t, i18n } = useTranslation();
  const { tripId, trip, stops, stopTimes, displayLegs } = route;
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const buildCurrentExportPlan = async (): Promise<TripRoutePlanExport> => {
    const dateRange =
      trip?.startDate && trip?.endDate
        ? `${formatDisplayDate(trip.startDate, i18n.language)} – ${formatDisplayDate(trip.endDate, i18n.language)}`
        : undefined;
    const budget = await api.get<{
      currency?: string;
      total_spent?: number;
      participant_totals?: Array<{ userId: string; name: string; amount: number; categories?: Array<{ categoryId: string; amount: number }> }>;
    }>(`/trips/${tripId}/budget`, { retry: true, timeoutMs: 25000 });

    return {
      tripName: trip?.name ?? t("tripWorkspace.currentTrip"),
      dateRange,
      stops: stops.map((stop) => ({
        day: stop.day,
        time: stopTimes[stop.id] ?? stop.time,
        name: stop.name,
        description: stop.description,
        tags: stop.tags.map((tag) => t(tag.labelKey)),
      })),
      legs: displayLegs,
      currency: budget.currency ?? trip?.currency ?? "BYN",
      totalSpent: budget.total_spent,
      participantTotals: budget.participant_totals,
    };
  };

  const handleExportPdf = async () => {
    if (exportingPdf || stops.length === 0) return;
    setExportingPdf(true);
    try {
      const plan = await buildCurrentExportPlan();
      await exportTripRoutePlanToPDF(plan, mapPanelRef.current, i18n.language);
    } catch {
      showToast.error(t("tripWorkspace.route.exportPdfError"));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (exportingExcel || stops.length === 0) return;
    setExportingExcel(true);
    try {
      const plan = await buildCurrentExportPlan();
      await exportTripRoutePlanToExcel(plan, i18n.language, mapPanelRef.current);
    } catch {
      showToast.error(t("pdf.fileCreateError"));
    } finally {
      setExportingExcel(false);
    }
  };

  return { exportingPdf, exportingExcel, exportPdf: handleExportPdf, exportExcel: handleExportExcel };
}
