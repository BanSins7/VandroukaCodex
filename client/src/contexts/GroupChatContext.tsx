import { createContext, useContext } from "react";

export interface GroupChatContextValue {
  connected: boolean;
  onlineUsers: Array<{ id: string; name: string }>;
}

const GroupChatContext = createContext<GroupChatContextValue | null>(null);

export function GroupChatProvider({ value, children }: { value: GroupChatContextValue; children: React.ReactNode }) {
  return <GroupChatContext.Provider value={value}>{children}</GroupChatContext.Provider>;
}

export function useOptionalGroupChatContext(): GroupChatContextValue | null {
  return useContext(GroupChatContext);
}
