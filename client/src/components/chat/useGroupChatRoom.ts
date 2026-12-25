/** The open chat: its trip, messages, participants, connection and rights. */
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { useOptionalGroupChatContext } from "../../contexts/GroupChatContext";
import { useGroupChat } from "../../hooks/useGroupChat";
import { ALESYA_ID, ALESYA_NAME } from "../../lib/alesyaMentions";
import { useAuthStore } from "../../store/authStore";
import { useSubscriptionStore } from "../../store/subscriptionStore";
import { useTripsStore } from "../../store/tripsStore";

interface GroupChatRoomOptions {
  groupId: string;
  currentUserId: string;
  mockMode: boolean;
  alesyaBranding: boolean;
}

export function useGroupChatRoom({ groupId, currentUserId, mockMode, alesyaBranding }: GroupChatRoomOptions) {
  const { t } = useTranslation();
  const activeTrip = useTripsStore((s) => s.trips.find((t) => t.id === (s.activeTrip ?? groupId)) ?? null);
  const { user, isGuest } = useAuthStore();
  const { canUseForTrip, loadTripAccess } = useSubscriptionStore();
  const allowGuestChat = mockMode || alesyaBranding;
  const useMockPipeline = mockMode || (alesyaBranding && isGuest);
  const billingTripId = activeTrip?.id ?? groupId;
  const canTriggerAlesya = mockMode || canUseForTrip(billingTripId, "canAccessAlesya");

  useEffect(() => {
    if (!billingTripId || mockMode || isGuest) return;
    void loadTripAccess(billingTripId).catch(() => undefined);
  }, [billingTripId, isGuest, loadTripAccess, mockMode]);

  const notifyGuestAuthRequired = () => {
    toast.error(t("groupChatExtra.authRequired"), { id: "group-chat-auth-required" });
  };
  const storedMessages = useMemo(() => activeTrip?.groupMessages ?? [], [activeTrip?.groupMessages]);

  const allParticipants = useMemo(() => {
    const members = activeTrip?.members ?? [];
    const people = [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you"), avatar: user?.avatar },
      ...members
        .filter((member) => member.id !== user?.id)
        .map((member) => ({ id: member.id, name: member.name, avatar: member.avatar })),
    ];
    if (canTriggerAlesya) {
      return [...people, { id: ALESYA_ID, name: ALESYA_NAME, avatar: undefined as string | undefined }];
    }
    return people;
  }, [activeTrip?.members, user, canTriggerAlesya, t]);

  const groupChatFromContext = useOptionalGroupChatContext();
  const groupChatFromHook = useGroupChat(groupChatFromContext ? null : (activeTrip?.id ?? groupId), currentUserId);
  const connection = groupChatFromContext ?? groupChatFromHook;
  const isOrganizer =
    activeTrip?.ownerId === user?.id ||
    (activeTrip?.members ?? []).some((m) => m.id === user?.id && m.role === "organizer");
  const participantById = useMemo(
    () => new Map(allParticipants.map((participant) => [participant.id, participant])),
    [allParticipants],
  );

  /** Reports a visitor without an account; true means the action has to stop. */
  const guestIsBlocked = () => {
    if (!isGuest || allowGuestChat) return false;
    notifyGuestAuthRequired();
    return true;
  };

  return {
    trip: activeTrip,
    user,
    isGuest,
    currentUserId,
    isOrganizer,
    alesyaBranding,
    canTriggerAlesya,
    /** Messages stay in the browser instead of going to the server. */
    localOnly: useMockPipeline,
    guestIsBlocked,
    messages: storedMessages,
    participants: allParticipants,
    participantById,
    connection,
  };
}

export type GroupChatRoom = ReturnType<typeof useGroupChatRoom>;
