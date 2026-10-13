"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import { LockKeyhole, MapPin, Menu } from "lucide-react";
import { AvatarGroup, Avatar } from "@/components/ui";
import { GroupChatProvider } from "@/contexts/GroupChatContext";
import { GroupChat } from "@/components/GroupChat";
import { TripChatParticipantsPanel } from "@/components/trip-workspace/TripChatParticipantsPanel";
import panelStyles from "@/components/trip-workspace/TripChatParticipantsPanel.module.scss";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { useTranslation } from "react-i18next";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { postAlesyaQuickReply } from "@/lib/alesyaChatReply";
import { handleTripChatCardAction } from "@/lib/tripChatCardActions";
import messengerStyles from "@/components/groups/GroupMessenger.module.scss";
import styles from "./TripChatView.module.scss";

interface TripChatViewProps {
  tripId: string;
}

export function TripChatView({ tripId }: TripChatViewProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const fetchGroupMessages = useTripsStore((s) => s.fetchGroupMessages);
  const { user, isGuest, isAuthenticated, isHydrated } = useAuthStore();
  const { loadTripAccess, canUseForTrip } = useSubscriptionStore();
  const tripBilling = useSubscriptionStore((state) => state.tripAccess[tripId]);
  const mobile = useTripWorkspaceMobile();
  const [toolbarPortal, setToolbarPortal] = useState<HTMLElement | null>(null);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const participantsSheetRef = useRef<HTMLElement>(null);
  useAccessibleOverlay({ open: participantsOpen && Boolean(mobile?.isMobile), containerRef: participantsSheetRef, onClose: () => setParticipantsOpen(false) });
  const [composePrefill, setComposePrefill] = useState<string | null>(null);

  const liveLocations = trip?.liveLocations ?? [];
  const mockMode = isGuest || !isAuthenticated;
  const liveChat = isAuthenticated && !isGuest;
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const canAccessGroupChat = mockMode || canUseForTrip(tripId, "canAccessGroupChat");

  useEffect(() => {
    if (!isHydrated || !liveChat || !tripId) return;
    void loadTripAccess(tripId).catch(() => undefined);
  }, [isHydrated, liveChat, tripId, loadTripAccess]);

  useEffect(() => {
    // Ждём isHydrated — иначе на холодной перезагрузке fetch уходит с пустым
    // access-токеном и сообщения Алеси не подтягиваются.
    if (!isHydrated || !liveChat || !tripId) return;
    void fetchGroupMessages(tripId);
  }, [isHydrated, liveChat, tripId, fetchGroupMessages]);

  const handleCardAction = useCallback(
    async (label: string) => {
      const result = await handleTripChatCardAction(tripId, trip ?? null, label, t, { mockMode });
      if (result.ok && result.alesyaText) {
        await postAlesyaQuickReply({
          tripId,
          text: result.alesyaText,
          livePersist: liveChat,
        });
      }
    },
    [tripId, trip, t, mockMode, liveChat]
  );

  const toggleParticipantsPanel = useCallback(() => {
    setParticipantsOpen((prev) => !prev);
  }, []);

  const closeParticipantsPanel = useCallback(() => setParticipantsOpen(false), []);

  const handleMessageMember = useCallback(
    (memberName: string) => {
      setComposePrefill(`@${memberName}, `);
      closeParticipantsPanel();
    },
    [closeParticipantsPanel]
  );

  useEffect(() => {
    const shouldOpen =
      searchParams.get("participants") === "1" || searchParams.get("group") === "1";
    const mention = searchParams.get("mention");
    if (mention) {
      setComposePrefill(`@${decodeURIComponent(mention)}, `);
      const params = new URLSearchParams(searchParams.toString());
      params.delete("mention");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
    if (!shouldOpen) return;

    setParticipantsOpen(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("participants");
    params.delete("group");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  const participants = [
    { id: user?.id ?? "me", name: user?.name ?? t("common.you"), avatar: user?.avatar },
    ...(trip?.members ?? []).filter((m) => m.id !== user?.id),
  ];

  const memberCount = trip?.members?.length ?? 0;
  const activeCount = trip?.workspaceMode === "solo" || memberCount === 0 ? 1 : memberCount;

  return (
    <GroupChatProvider tripId={tripId} currentUserId={user?.id ?? "me"} live={liveChat}>
    <div className={styles.root}>
      <header className={cn(messengerStyles.header, styles.chatHeader)}>
        <div className={messengerStyles.headerMain}>
          {mobile?.isMobile && (
            <button
              type="button"
              className={styles.menuBtn}
              onClick={mobile.openNav}
              aria-label={t("tripWorkspace.nav.menu")}
            >
              <Menu size={20} />
            </button>
          )}
          <button
            type="button"
            className={cn(
              messengerStyles.avatarBtn,
              styles.participantsBtn,
              participantsOpen && styles.participantsBtnActive
            )}
            onClick={toggleParticipantsPanel}
            aria-label={t("tripWorkspace.chat.participantsPanel.toggle")}
            aria-expanded={participantsOpen}
          >
            <AvatarGroup max={4}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="sm" />
              ))}
            </AvatarGroup>
          </button>
          <div className={messengerStyles.headerInfo}>
            <div className={messengerStyles.headerTitleRow}>
              <span className={messengerStyles.headerTitle}>
                {trip?.name ?? t("tripWorkspace.chat.title")}
              </span>
            </div>
            <div className={messengerStyles.headerMeta}>
              <span>{t("tripWorkspace.chat.active", { count: activeCount })}</span>
            </div>
          </div>
        </div>
        <div className={messengerStyles.headerActions}>
          <div className={messengerStyles.headerToolbarSlot} ref={setToolbarPortal} />
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.chatColumn}>
          {liveLocations.length > 0 && (
            <div className={styles.liveLocationsBar} role="status">
              <MapPin size={14} aria-hidden />
              <span>
                {t("tripWorkspace.chat.liveLocations", {
                  count: liveLocations.length,
                })}
              </span>
              <span className={styles.liveLocationsNames}>
                {liveLocations.map((loc) => loc.userName).join(", ")}
              </span>
            </div>
          )}
          <div className={messengerStyles.chatArea}>
            {!canAccessGroupChat && liveChat ? (
              <div className={styles.paywall}>
                <div className={styles.paywallIcon}><LockKeyhole size={24} /></div>
                <h2>{t("subscription.upgradeRequired")}</h2>
                <p>
                  {tripBilling?.billingMode === "organizer"
                    ? t("subscription.groupPaymentPending")
                    : t("subscription.alesyaPaidDesc")}
                </p>
                {tripBilling?.billingMode !== "organizer" || tripBilling?.isOrganizer ? (
                  <button
                    type="button"
                    onClick={() => router.push(withLocale(`/dashboard/profile/billing?tripId=${encodeURIComponent(tripId)}`, locale))}
                  >
                    {t("subscription.goToBilling")}
                  </button>
                ) : null}
              </div>
            ) : (
              <GroupChat
                groupId={tripId}
                currentUserId={user?.id ?? "me"}
                isOpen
                onClose={() => {}}
                variant="inline"
                hideHeader
                messengerMode
                mockMode={mockMode}
                alesyaBranding
                toolbarPortal={toolbarPortal}
                composePrefill={composePrefill}
                onCardAction={handleCardAction}
              />
            )}
          </div>
        </div>

        <TripChatParticipantsPanel
          tripId={tripId}
          open={participantsOpen}
          onClose={closeParticipantsPanel}
          variant="sidebar"
          onMessageMember={handleMessageMember}
        />
      </div>

      {participantsOpen && (
        <>
          <button
            type="button"
            className={panelStyles.sheetBackdrop}
            aria-label={t("tripWorkspace.chat.participantsPanel.close")}
            onClick={closeParticipantsPanel}
          />
          <TripChatParticipantsPanel
            tripId={tripId}
            open={participantsOpen}
            onClose={closeParticipantsPanel}
            variant="sheet"
            overlayRef={participantsSheetRef}
            onMessageMember={handleMessageMember}
          />
        </>
      )}
    </div>
    </GroupChatProvider>
  );
}
