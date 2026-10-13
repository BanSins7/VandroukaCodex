"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { GroupTripList } from "@/components/groups/GroupTripList";
import { GroupMessenger } from "@/components/groups/GroupMessenger";
import { GroupContextPanel, type ContextTab } from "@/components/groups/GroupContextPanel";
import { GroupChatProvider } from "@/contexts/GroupChatContext";
import { PageTransition } from "@/components/PageTransition";
import { useTripsStore } from "@/store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { useAuthStore } from "@/store/authStore";
import { Modal } from "@/components/ui/Modal";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import styles from "./GroupsScreen.module.scss";
import sheetStyles from "@/components/groups/GroupContextPanel.module.scss";

export function GroupsScreenClient() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { trips, activeTrip: activeTripId, setActiveTrip } = useTripsStore(
    useShallow((s) => ({ trips: s.trips, activeTrip: s.activeTrip, setActiveTrip: s.setActiveTrip }))
  );
  const { user } = useAuthStore();

  const [contextTab, setContextTab] = useState<ContextTab>("plan");
  const [contextSheetOpen, setContextSheetOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [mobileTripPickerOpen, setMobileTripPickerOpen] = useState(false);
  const alisaPromptRef = useRef<((prompt: string) => void) | null>(null);
  const contextSheetRef = useRef<HTMLElement>(null);
  useAccessibleOverlay({ open: contextSheetOpen, containerRef: contextSheetRef, onClose: () => setContextSheetOpen(false) });

  const activeTrip = trips.find((tr) => tr.id === activeTripId) ?? null;

  useEffect(() => {
    const tripParam = searchParams.get("trip");
    if (!tripParam) return;
    const exists = trips.some((tr) => tr.id === tripParam);
    if (exists && tripParam !== activeTripId) {
      setActiveTrip(tripParam);
    }
  }, [searchParams, trips, activeTripId, setActiveTrip]);

  const syncTripQuery = useCallback(
    (tripId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("trip", tripId);
      router.replace(`/dashboard/groups?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const handleSelectTrip = useCallback(
    (tripId: string) => {
      syncTripQuery(tripId);
      setMobileTripPickerOpen(false);
    },
    [syncTripQuery]
  );

  const handleOpenContext = useCallback((tab: ContextTab = "plan") => {
    setContextTab(tab);
    if (typeof window !== "undefined" && window.innerWidth <= 1024) {
      setContextSheetOpen(true);
    }
  }, []);

  const handleInvite = useCallback(() => {
    setContextTab("group");
    setInviteOpen(true);
    if (typeof window !== "undefined" && window.innerWidth <= 1024) {
      setContextSheetOpen(true);
    }
  }, []);

  const handleAskAlisa = useCallback((prompt: string) => {
    alisaPromptRef.current?.(`@AI Гид, ${prompt}`);
    if (typeof window !== "undefined" && window.innerWidth <= 1024) {
      setContextSheetOpen(false);
    }
  }, []);

  const registerAlisaHandler = useCallback((handler: (prompt: string) => void) => {
    alisaPromptRef.current = handler;
  }, []);

  return (
    <PageTransition>
      <div className={styles.messengerLayout}>
        <GroupTripList onSelectTrip={handleSelectTrip} />

        {activeTrip ? (
          <GroupChatProvider tripId={activeTrip.id} currentUserId={user?.id ?? ""}>
            <GroupMessenger
              tripId={activeTrip.id}
              onOpenContext={handleOpenContext}
              onInvite={handleInvite}
              onSwitchTrip={() => setMobileTripPickerOpen(true)}
              showMobileTripSwitcher
              onRegisterAlisa={registerAlisaHandler}
            />
          </GroupChatProvider>
        ) : (
          <GroupMessenger
            tripId={null}
            onOpenContext={handleOpenContext}
            onInvite={handleInvite}
            onSwitchTrip={() => setMobileTripPickerOpen(true)}
            showMobileTripSwitcher
          />
        )}

        <GroupContextPanel
          tripId={activeTrip?.id ?? null}
          activeTab={contextTab}
          onTabChange={setContextTab}
          inviteOpen={inviteOpen}
          onInviteOpenChange={setInviteOpen}
          onAskAlisa={activeTrip ? handleAskAlisa : undefined}
          variant="sidebar"
        />
      </div>

      {contextSheetOpen && (
        <>
          <button
            type="button"
            className={sheetStyles.sheetBackdrop}
            aria-label={t("common.close")}
            onClick={() => setContextSheetOpen(false)}
          />
          <GroupContextPanel
            tripId={activeTrip?.id ?? null}
            activeTab={contextTab}
            onTabChange={setContextTab}
            inviteOpen={inviteOpen}
            onInviteOpenChange={setInviteOpen}
            onAskAlisa={activeTrip ? handleAskAlisa : undefined}
            onClose={() => setContextSheetOpen(false)}
            variant="sheet"
            overlayRef={contextSheetRef}
          />
        </>
      )}

      <Modal
        open={mobileTripPickerOpen}
        onClose={() => setMobileTripPickerOpen(false)}
        title={t("groupsMessenger.switchTrip")}
      >
        <div className={styles.mobileTripPicker}>
          <GroupTripList onSelectTrip={handleSelectTrip} />
        </div>
      </Modal>
    </PageTransition>
  );
}
