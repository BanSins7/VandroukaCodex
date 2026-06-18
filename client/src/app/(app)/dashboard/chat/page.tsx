import type { Metadata } from "next";
import { ChatScreenClient } from "@/components/screens/ChatScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/chat",
  "AI-гид — AI-гид",
  "Чат с AI-гидом для планирования маршрутов по Беларуси"
);

export default function ChatPage() {
  return <ChatScreenClient />;
}
