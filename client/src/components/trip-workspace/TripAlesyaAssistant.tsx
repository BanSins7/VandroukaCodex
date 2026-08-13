"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  clearAlesyaSpotlights,
  getTripAlesyaContext,
  getTripSectionFromPath,
} from "@/lib/tripAlesyaContext";
import { fetchTripSectionAlesyaReply } from "@/lib/alesyaChatReply";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { useTripsStore, type GroupMessage } from "@/store/tripsStore";
import { AlesyaWidget, type AlesyaWidgetMessage } from "@/components/alesya/AlesyaWidget";

interface TripAlesyaAssistantProps {
  tripId: string;
  embedded?: boolean;
}

export function TripAlesyaAssistant({ tripId, embedded = false }: TripAlesyaAssistantProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  const section = getTripSectionFromPath(pathname, tripId);
  const context = useMemo(
    () => getTripAlesyaContext(section, trip?.name ?? t("tripWorkspace.currentTrip"), t),
    [section, trip?.name, t]
  );

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<AlesyaWidgetMessage[]>([]);
  useEffect(() => {
    if (!context) return;
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content: t("tripWorkspace.assistant.welcomeShort"),
      },
    ]);
    clearAlesyaSpotlights();
  }, [context, t, trip?.name]);

  const widgetOpen = embedded || open;

  useEffect(() => {
    if (!widgetOpen) {
      clearAlesyaSpotlights();
    }
  }, [widgetOpen]);

  useEffect(() => () => clearAlesyaSpotlights(), []);

  const pushAssistantReply = useCallback(
    (text: string) => {
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", content: text }]);
    },
    []
  );

  const handleUserMessage = useCallback(
    async (raw: string) => {
      if (!context || !trip) return;
      const text = raw.trim();
      if (!text) return;

      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: text }]);
      setDraft("");
      setTyping(true);

      try {
        const sectionTitle = t(context.titleKey, context.titleFallback);
        const now = new Date().toISOString();
        const recentMessages: GroupMessage[] = [
          ...messages.map((message) => ({
            id: message.id,
            userId: message.role === "assistant" ? "alesya" : "local-user",
            userName: message.role === "assistant" ? "Алеся" : "Пользователь",
            text: message.content,
            timestamp: now,
            type: message.role === "assistant" ? "ai" as const : "user" as const,
            reactions: [],
          })),
          {
            id: `current-${Date.now()}`,
            userId: "local-user",
            userName: "Пользователь",
            text,
            timestamp: now,
            type: "user" as const,
            reactions: [],
          },
        ].slice(-10);

        const reply = await fetchTripSectionAlesyaReply(
          text,
          trip,
          sectionTitle,
          recentMessages
        );
        pushAssistantReply(reply.text);
      } catch {
        pushAssistantReply(
          t("onboarding.alesyaError")
        );
      } finally {
        setTyping(false);
      }
    },
    [context, messages, trip, pushAssistantReply, t]
  );

  if (!context) return null;

  const isMobile = mobile?.isMobile ?? false;
  const hideFab = isMobile && (mobile?.keyboardOpen || open);

  return (
    <AlesyaWidget
      contextLabel=""
      open={widgetOpen}
      onOpenChange={embedded ? () => undefined : setOpen}
      messages={messages}
      draft={draft}
      onDraftChange={setDraft}
      onSubmit={() => void handleUserMessage(draft)}
      typing={typing}
      hideFab={hideFab}
      layout={embedded ? "default" : isMobile ? "mobile" : "default"}
      embedded={embedded}
      hideHeader={embedded}
      panelId="trip-alesya-panel"
    />
  );
}
