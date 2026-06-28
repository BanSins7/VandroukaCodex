"use client";

import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { useGroupChat } from "@/hooks/useGroupChat";

type GroupChatHookReturn = ReturnType<typeof useGroupChat>;

export type GroupChatStateContextValue = Pick<
  GroupChatHookReturn,
  "connected" | "connectionState" | "onlineUsers" | "typingUsers"
>;

export type GroupChatActionsContextValue = Pick<
  GroupChatHookReturn,
  | "sendMessage"
  | "sendTyping"
  | "sendStopTyping"
  | "sendAiTyping"
  | "sendAiStopTyping"
  | "addReaction"
  | "createPoll"
  | "votePoll"
  | "sendLocationShare"
  | "sendLocationOff"
  | "deleteMessage"
  | "editMessage"
  | "loadMoreMessages"
  | "markAsRead"
>;

export type GroupChatContextValue = GroupChatStateContextValue & GroupChatActionsContextValue;

const GroupChatStateContext = createContext<GroupChatStateContextValue | null>(null);
const GroupChatActionsContext = createContext<GroupChatActionsContextValue | null>(null);

export function GroupChatProvider({
  tripId,
  currentUserId,
  live = true,
  children,
}: {
  tripId: string | null;
  currentUserId: string;
  live?: boolean;
  children: ReactNode;
}) {
  const chat = useGroupChat(live ? tripId : null, currentUserId);

  const stateValue = useMemo<GroupChatStateContextValue>(
    () => ({
      connected: chat.connected,
      connectionState: chat.connectionState,
      onlineUsers: chat.onlineUsers,
      typingUsers: chat.typingUsers,
    }),
    [chat.connected, chat.connectionState, chat.onlineUsers, chat.typingUsers]
  );

  const actionsValue = useMemo<GroupChatActionsContextValue>(
    () => ({
      sendMessage: chat.sendMessage,
      sendTyping: chat.sendTyping,
      sendStopTyping: chat.sendStopTyping,
      sendAiTyping: chat.sendAiTyping,
      sendAiStopTyping: chat.sendAiStopTyping,
      addReaction: chat.addReaction,
      createPoll: chat.createPoll,
      votePoll: chat.votePoll,
      sendLocationShare: chat.sendLocationShare,
      sendLocationOff: chat.sendLocationOff,
      deleteMessage: chat.deleteMessage,
      editMessage: chat.editMessage,
      loadMoreMessages: chat.loadMoreMessages,
      markAsRead: chat.markAsRead,
    }),
    [
      chat.sendMessage,
      chat.sendTyping,
      chat.sendStopTyping,
      chat.sendAiTyping,
      chat.sendAiStopTyping,
      chat.addReaction,
      chat.createPoll,
      chat.votePoll,
      chat.sendLocationShare,
      chat.sendLocationOff,
      chat.deleteMessage,
      chat.editMessage,
      chat.loadMoreMessages,
      chat.markAsRead,
    ]
  );

  return (
    <GroupChatActionsContext.Provider value={actionsValue}>
      <GroupChatStateContext.Provider value={stateValue}>{children}</GroupChatStateContext.Provider>
    </GroupChatActionsContext.Provider>
  );
}

export function useGroupChatState(): GroupChatStateContextValue {
  const ctx = useContext(GroupChatStateContext);
  if (!ctx) {
    throw new Error("useGroupChatState must be used within GroupChatProvider");
  }
  return ctx;
}

export function useOptionalGroupChatState(): GroupChatStateContextValue | null {
  return useContext(GroupChatStateContext);
}

export function useGroupChatActions(): GroupChatActionsContextValue {
  const ctx = useContext(GroupChatActionsContext);
  if (!ctx) {
    throw new Error("useGroupChatActions must be used within GroupChatProvider");
  }
  return ctx;
}

export function useOptionalGroupChatActions(): GroupChatActionsContextValue | null {
  return useContext(GroupChatActionsContext);
}

export function useGroupChatContext(): GroupChatContextValue {
  const state = useGroupChatState();
  const actions = useGroupChatActions();
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
}

export function useOptionalGroupChatContext(): GroupChatContextValue | null {
  const state = useOptionalGroupChatState();
  const actions = useOptionalGroupChatActions();
  return useMemo(() => {
    if (!state || !actions) return null;
    return { ...state, ...actions };
  }, [state, actions]);
}
