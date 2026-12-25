/** Changes the visitor makes to a saved route: order, transport, times and stops. */
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { removeLocationSelection, saveTripRoute, updateLocationSelection } from "@/hooks/useTripWorkspaceSections";
import { catalogCleanName } from "@/lib/catalogLocations";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import {
  ORIGIN_STOP_ID,
  computeLegMetrics,
  enrichRouteLegsWithRouting,
  formatRouteDistance,
  formatRouteDuration,
} from "@/lib/routeLegRouting";
import { showToast } from "@/lib/toast";
import { estimateTransportMetrics } from "@/lib/transportEstimator";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { getLegModeOptions, type RouteLegMode, type RouteStop } from "@/types/tripRoute";
import { rebuildLegsForStops, reorderStopsIntoExistingSchedule, stopChronologyValue } from "./routeEditing";
import type { TripRouteData } from "./useTripRouteData";

export function useRouteEditing(route: TripRouteData) {
  const { t, i18n } = useTranslation();
  const {
    tripId, trip, isGuest, currentMembershipId, tripLocations, refetch, refetchLocations,
    stops, setStops, legs, setLegs, displayLegs, setDisplayLegs, stopTimes, setStopTimes,
  } = route;
  const [reorderingStops, setReorderingStops] = useState(false);
  const [legPickerIndex, setLegPickerIndex] = useState<number | null>(null);
  const [updatingLegMode, setUpdatingLegMode] = useState(false);
  const [editTimeStop, setEditTimeStop] = useState<RouteStop | null>(null);
  const [draftTime, setDraftTime] = useState("");

  const persistReorderedStops = useCallback(async (activeId: string, overId: string) => {
    if (reorderingStops) return;
    const nextStops = reorderStopsIntoExistingSchedule(stops, activeId, overId);
    if (!nextStops) return;

    const previousStops = stops;
    const previousLegs = legs;
    const rebuiltLegs = rebuildLegsForStops(nextStops, legs);
    setReorderingStops(true);
    setStops(nextStops);
    setLegs(rebuiltLegs);
    setDisplayLegs(rebuiltLegs);
    setStopTimes(Object.fromEntries(nextStops.map((stop) => [stop.id, stop.time])));

    try {
      const nextLegs = await enrichRouteLegsWithRouting(nextStops, rebuiltLegs, i18n.language).catch(() => rebuiltLegs);
      setLegs(nextLegs);
      setDisplayLegs(nextLegs);
      if (!isGuest) {
        await ensureTripOnServer(tripId);
        // Direct route write is canonical: the server rebuilds calendar in the
        // same transaction and broadcasts route/calendar update events.
        await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
        dispatchItineraryUpdated(tripId);
        await Promise.all([refetch(), refetchLocations()]);
      }
      showToast.success(t("tripWorkspace.route.orderSaved"));
    } catch {
      setStops(previousStops);
      setLegs(previousLegs);
      setDisplayLegs(previousLegs);
      setStopTimes(Object.fromEntries(previousStops.map((stop) => [stop.id, stop.time])));
      showToast.error(t("tripWorkspace.route.orderSaveError"));
    } finally {
      setReorderingStops(false);
    }
  }, [
    i18n.language, isGuest, legs, refetch, refetchLocations, reorderingStops,
    setDisplayLegs, setLegs, setStopTimes, setStops, stops, t, tripId,
  ]);

  const legPickerOptions = useMemo(() => {
    if (legPickerIndex == null || legPickerIndex < 0) return [];
    const leg = displayLegs[legPickerIndex];
    const fromStop = stops[legPickerIndex];
    const toStop = stops[legPickerIndex + 1];
    if (!leg || !fromStop || !toStop) return [];

    const from = { lat: fromStop.coordinates[0], lon: fromStop.coordinates[1] };
    const to = { lat: toStop.coordinates[0], lon: toStop.coordinates[1] };
    return getLegModeOptions(leg).map((option) => {
      const estimate = estimateTransportMetrics(from, to, option.mode);
      if (!estimate) return option;
      return {
        ...option,
        duration: `≈${formatRouteDuration(estimate.durationMinutes * 60, i18n.language)}`,
        distance: `≈${formatRouteDistance(estimate.distanceKm * 1000, i18n.language)}`,
        via: estimate.via,
      };
    });
  }, [displayLegs, i18n.language, legPickerIndex, stops]);

  const applyLegSelection = async (mode: RouteLegMode) => {
    if (legPickerIndex == null || legPickerIndex < 0 || updatingLegMode) return;
    const index = legPickerIndex;
    const sourceLeg = legs[index];
    const fromStop = stops[index];
    const toStop = stops[index + 1];
    if (!sourceLeg || !fromStop || !toStop) return;

    setUpdatingLegMode(true);
    try {
      const metrics = await computeLegMetrics(
        { lat: fromStop.coordinates[0], lon: fromStop.coordinates[1] },
        { lat: toStop.coordinates[0], lon: toStop.coordinates[1] },
        mode,
        i18n.language
      );
      const nextLegs = legs.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              mode,
              duration: metrics?.duration ?? item.duration,
              distance: metrics?.distance ?? item.distance,
              via: metrics?.via,
              segments: undefined,
            }
          : item
      );

      setLegs(nextLegs);
      setDisplayLegs(nextLegs);
      setLegPickerIndex(null);

      if (!isGuest) {
        await ensureTripOnServer(tripId);
        await saveTripRoute(tripId, { stops, legs: nextLegs });
        dispatchItineraryUpdated(tripId);
        await refetch();
      }
      showToast.success(t("tripWorkspace.route.transportUpdated"));
    } catch {
      setLegs(legs);
      setDisplayLegs(displayLegs);
      showToast.error(t("tripWorkspace.route.transportUpdateError"));
    } finally {
      setUpdatingLegMode(false);
    }
  };

  const openEditTime = (stop: RouteStop) => {
    setEditTimeStop(stop);
    setDraftTime(stopTimes[stop.id] ?? stop.time);
  };

  const saveStopTime = async () => {
    if (!editTimeStop || !draftTime.trim()) return;
    const normalized = draftTime.trim();
    const nextTimeValue = stopChronologyValue(editTimeStop, normalized);
    if (nextTimeValue == null) {
      showToast.error(t("tripWorkspace.route.invalidTime"));
      return;
    }

    const stopIndex = stops.findIndex((stop) => stop.id === editTimeStop.id);
    const previous = stopIndex > 0 ? stops[stopIndex - 1] : null;
    const next = stopIndex >= 0 ? stops[stopIndex + 1] : null;
    const previousValue = previous ? stopChronologyValue(previous, stopTimes[previous.id] ?? previous.time) : null;
    const nextValue = next ? stopChronologyValue(next, stopTimes[next.id] ?? next.time) : null;

    if (previousValue != null && nextTimeValue <= previousValue) {
      showToast.error(t("tripWorkspace.route.timeBeforePrevious"));
      return;
    }
    if (nextValue != null && nextTimeValue >= nextValue) {
      showToast.error(t("tripWorkspace.route.timeAfterNext"));
      return;
    }

    const previousStops = stops;
    const previousTime = stopTimes[editTimeStop.id] ?? editTimeStop.time;
    const nextStops = stops.map((stop) =>
      stop.id === editTimeStop.id ? { ...stop, time: normalized } : stop
    );
    setStops(nextStops);
    setStopTimes((prev) => ({ ...prev, [editTimeStop.id]: normalized }));
    setEditTimeStop(null);

    if (isGuest) {
      showToast.success(t("tripWorkspace.route.timeSaved"));
      return;
    }

    try {
      await ensureTripOnServer(tripId);
      await saveTripRoute(tripId, { stops: nextStops, legs });
      dispatchItineraryUpdated(tripId);
      void refetch();
      showToast.success(t("tripWorkspace.route.timeSaved"));
    } catch {
      setStops(previousStops);
      setStopTimes((prev) => ({ ...prev, [editTimeStop.id]: previousTime }));
      showToast.error(t("tripWorkspace.route.timeSaveError"));
    }
  };

  const removeStopFromRoute = async (stop: RouteStop) => {
    if (stop.type === "free-day" || stop.id === ORIGIN_STOP_ID) {
      showToast.error(t("tripWorkspace.route.removeGeneratedStopError"));
      return;
    }

    const catalog = tripLocations?.selected ?? [];
    const selected = catalog.map((selection) => selection.id);
    const explicitPlaceId = stop.placeId?.trim();
    const catalogId =
      stop.type === "attraction"
        ? ((explicitPlaceId && selected.includes(explicitPlaceId) ? explicitPlaceId : null) ??
          selected.find((id) =>
            catalog.some((c) => c.id === id && catalogCleanName(c.name, c.id) === catalogCleanName(stop.name, stop.id))
          ) ??
          null)
        : null;

    if (catalogId) {
      try {
        if (isGuest) {
          const nextStops = stops.filter((item) => item.id !== stop.id);
          setStops(nextStops);
          setLegs(rebuildLegsForStops(nextStops, legs));
        } else {
          const selection = catalog.find((item) => item.id === catalogId);
          if (!selection) throw new Error("Activity selection not found");
          const legacyMembershipId = selection.addedBy
            ? trip?.members?.find((member) => member.id === selection.addedBy)?.membershipId
            : undefined;
          const assignedMembershipIds = selection.assignedMembershipIds.length > 0
            ? selection.assignedMembershipIds
            : legacyMembershipId
              ? [legacyMembershipId]
              : [];
          const selectedByCurrentMember = currentMembershipId
            ? assignedMembershipIds.includes(currentMembershipId)
            : false;

          if (!selectedByCurrentMember) {
            const canRemoveLegacyGroupSelection =
              trip?.permissions?.role === "organizer" && assignedMembershipIds.length === 0;
            if (!canRemoveLegacyGroupSelection) {
              showToast.info(t("tripWorkspace.route.stopSelectedByAnotherParticipant"));
              return;
            }
          }

          await ensureTripOnServer(tripId);
          const nextAssignments = currentMembershipId
            ? assignedMembershipIds.filter((membershipId) => membershipId !== currentMembershipId)
            : [];
          if (assignedMembershipIds.length === 0 || nextAssignments.length === 0) {
            await removeLocationSelection(tripId, selection.selectionId, selection.revision);
          } else {
            await updateLocationSelection(tripId, selection.selectionId, {
              revision: selection.revision,
              assignedMembershipIds: nextAssignments,
            });
          }
          dispatchItineraryUpdated(tripId);
          await refetch();
          await refetchLocations();
        }
        showToast.info(t("tripWorkspace.route.stopRemoved", { name: stop.name }));
      } catch {
        showToast.error(t("tripWorkspace.route.removeStopError"));
      }
      return;
    }

    if (stop.type === "attraction") {
      showToast.error(t("tripWorkspace.route.removeStopError"));
      return;
    }

    // Service/custom rows are route-level choices. Removing them must not mutate
    // the canonical catalog selection set; persist the remaining route directly.
    const nextStops = stops.filter((item) => item.id !== stop.id);
    const rebuiltLegs = rebuildLegsForStops(nextStops, legs);

    try {
      const nextLegs = await enrichRouteLegsWithRouting(nextStops, rebuiltLegs, i18n.language).catch(() => rebuiltLegs);
      setStops(nextStops);
      setLegs(nextLegs);
      setDisplayLegs(nextLegs);
      if (!isGuest) {
        await ensureTripOnServer(tripId);
        await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
        dispatchItineraryUpdated(tripId);
        await refetch();
      }
      showToast.info(t("tripWorkspace.route.stopRemoved", { name: stop.name }));
    } catch {
      await refetch();
      showToast.error(t("tripWorkspace.route.removeStopError"));
    }
  };

  return {
    reorderingStops,
    reorderStops: persistReorderedStops,
    removeStop: removeStopFromRoute,
    legPicker: {
      index: legPickerIndex,
      open: setLegPickerIndex,
      close: () => setLegPickerIndex(null),
      options: legPickerOptions,
      saving: updatingLegMode,
      select: applyLegSelection,
    },
    timeEditor: {
      stop: editTimeStop,
      open: openEditTime,
      close: () => setEditTimeStop(null),
      value: draftTime,
      setValue: setDraftTime,
      save: saveStopTime,
    },
  };
}

export type RouteEditing = ReturnType<typeof useRouteEditing>;
