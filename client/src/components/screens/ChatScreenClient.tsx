"use client";

import { useRouter } from "next/navigation";
import { ChatScreen } from "@/screens/ChatScreen";
import { useTripsStore } from "@/store/tripsStore";
import { PageTransition } from "@/components/PageTransition";

export function ChatScreenClient() {
  const router = useRouter();
  const activeTripId = useTripsStore((s) => s.activeTrip);
  const travelRoute = useTripsStore((s) => {
    const trip = s.activeTrip ? s.trips.find((t) => t.id === s.activeTrip) : null;
    return trip?.route ?? null;
  });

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
