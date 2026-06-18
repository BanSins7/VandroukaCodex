"use client";

import { useRouter } from "next/navigation";
import { ChatScreen } from "@/screens/ChatScreen";
import { useTripsStore } from "@/store/tripsStore";
import { PageTransition } from "@/components/PageTransition";

export function ChatScreenClient() {
  const router = useRouter();
  const { trips, activeTrip: activeTripId } = useTripsStore();
  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;
  const travelRoute = activeTrip?.route ?? null;

  return (
    <PageTransition fullscreen>
      {/* key перемонтирует ChatScreen при смене активного трипа — сбрасывает геолокацию и состояние */}
      <ChatScreen
        key={activeTripId ?? "no-trip"}
        currentRoute={travelRoute}
        onRouteUpdate={() => {}}
        onOpenMap={() => router.push("/dashboard/map")}
      />
    </PageTransition>
  );
}
