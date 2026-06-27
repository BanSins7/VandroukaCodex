"use client";

import { createContext, useContext } from "react";

export interface GroupChatContextValue {
  connected: boolean;
  onlineUsers: string[];
}

const GroupChatContext = createContext<GroupChatContextValue | null>(null);

export function GroupChatContextProvider({
  value,
  children,
}: {
  value: GroupChatContextValue;
  children: React.ReactNode;
}) {
  return <GroupChatContext.Provider value={value}>{children}</GroupChatContext.Provider>;
}

export function useOptionalGroupChatContext() {
  return useContext(GroupChatContext);
}
