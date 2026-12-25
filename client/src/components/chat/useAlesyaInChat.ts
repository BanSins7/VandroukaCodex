/** Asks Alesya from the chat and shows that she is answering. */
import { useCallback, useState } from "react";
import { invokeAlesyaWidget, triggerAlesyaReply } from "../../lib/alesyaChatReply";
import { ALESYA_ID } from "../../lib/alesyaMentions";
import { useTripsStore } from "../../store/tripsStore";
import type { GroupChatRoom } from "./useGroupChatRoom";

export function useAlesyaInChat(room: GroupChatRoom) {
  const { trip, messages, currentUserId, localOnly, canTriggerAlesya, connection } = room;
  const { sendAiTyping, sendAiStopTyping, typingUsers } = connection;
  const addGroupMessage = useTripsStore((state) => state.addGroupMessage);
  const [aiGuideTyping, setAiGuideTyping] = useState(false);

  const setTyping = useCallback(
    (typing: boolean) => {
      setAiGuideTyping(typing);
      if (!localOnly) {
        if (typing) sendAiTyping();
        else sendAiStopTyping();
      }
    },
    [localOnly, sendAiTyping, sendAiStopTyping],
  );

  const request = () => ({
    trip: trip!,
    recentMessages: messages,
    livePersist: !localOnly,
    currentUserId,
    onTypingChange: setTyping,
    addLocalMessage: (message: Parameters<typeof addGroupMessage>[1]) => addGroupMessage(trip!.id, message),
  });

  return {
    typing: aiGuideTyping || typingUsers.some((typingUser) => typingUser.userId === ALESYA_ID),
    setTyping,
    /** Answers a message that mentions her. */
    reply: (text: string) => void triggerAlesyaReply({ text, ...request() }),
    /** Runs a prompt from one of her cards. */
    ask: (prompt: string) => {
      if (!trip || !canTriggerAlesya) return;
      void invokeAlesyaWidget({ prompt, ...request() });
    },
  };
}

export type AlesyaInChat = ReturnType<typeof useAlesyaInChat>;
