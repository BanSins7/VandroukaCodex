"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useGroupChat } from "@/hooks/useGroupChat";

type GroupChatContextValue = ReturnType<typeof useGroupChat>;

const GroupChatContext = createContext<GroupChatContextValue | null>(null);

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
  const value = useGroupChat(live ? tripId : null, currentUserId);
  return <GroupChatContext.Provider value={value}>{children}</GroupChatContext.Provider>;
}

export function useGroupChatContext(): GroupChatContextValue {
  const ctx = useContext(GroupChatContext);
  if (!ctx) {
    throw new Error("useGroupChatContext must be used within GroupChatProvider");
  }
  return ctx;
}

export function useOptionalGroupChatContext(): GroupChatContextValue | null {
  return useContext(GroupChatContext);
}
