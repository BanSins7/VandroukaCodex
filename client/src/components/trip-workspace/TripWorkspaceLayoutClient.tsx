"use client";

import { ReactNode, useEffect, useLayoutEffect } from "react";
import { GroupChatProvider } from "@/contexts/GroupChatContext";
import { PageTransition } from "@/components/PageTransition";
import { TripWorkspaceShell } from "@/components/trip-workspace/TripWorkspaceShell";
import { TripAlesyaAssistant } from "@/components/trip-workspace/TripAlesyaAssistant";
import { TripPageSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import { getTripSectionFromPath } from "@/lib/tripAlesyaContext";
import { ensureTripWorkspaceTripInStore } from "@/lib/ensureTripWorkspaceTrip";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { usePathname } from "next/navigation";

export function TripWorkspaceLayoutClient({
  tripId,
  children,
}: {
  tripId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { user, isGuest, isAuthenticated, isHydrated } = useAuthStore();

  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  useLayoutEffect(() => {
    ensureTripWorkspaceTripInStore(tripId);
  }, [tripId]);

  useEffect(() => {
    ensureTripWorkspaceTripInStore(tripId);
    const unsub = useTripsStore.persist.onFinishHydration(() => {
      ensureTripWorkspaceTripInStore(tripId);
    });
    return unsub;
  }, [tripId]);

  useEffect(() => {
    if (!trip) {
      ensureTripWorkspaceTripInStore(tripId);
    }
  }, [trip, tripId]);

  useEffect(() => {
    if (!isHydrated || isGuest || !isAuthenticated) return;
    void useTripsStore.getState().syncTrip(tripId);
  }, [tripId, isHydrated, isGuest, isAuthenticated]);

  const section = getTripSectionFromPath(pathname, tripId);
  const showAlesyaAssistant = section !== "chat";
  const liveChat = isHydrated && isAuthenticated && !isGuest;

  if (!trip) {
    return (
      <PageTransition>
        <TripWorkspaceShell tripId={tripId}>
          <TripPageSkeleton section={section} />
        </TripWorkspaceShell>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <TripWorkspaceShell tripId={tripId}>
        <GroupChatProvider tripId={tripId} currentUserId={user?.id ?? "me"} live={liveChat}>
          {children}
        </GroupChatProvider>
        {showAlesyaAssistant && <TripAlesyaAssistant tripId={tripId} />}
      </TripWorkspaceShell>
    </PageTransition>
  );
}
