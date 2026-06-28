"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  applyAlesyaSpotlight,
  buildContextualReply,
  clearAlesyaSpotlights,
  findSpotlight,
  getTripAlesyaContext,
  getTripSectionFromPath,
} from "@/lib/tripAlesyaContext";
import { cn } from "@/lib/utils";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { useTripsStore } from "@/store/tripsStore";
import { AlesyaWidget, type AlesyaWidgetMessage } from "@/components/alesya/AlesyaWidget";
import widgetStyles from "@/components/alesya/AlesyaWidget.module.scss";

interface TripAlesyaAssistantProps {
  tripId: string;
}

export function TripAlesyaAssistant({ tripId }: TripAlesyaAssistantProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  const section = getTripSectionFromPath(pathname, tripId);
  const context = useMemo(
    () => getTripAlesyaContext(section, trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка"), t),
    [section, trip?.name, t]
  );

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<AlesyaWidgetMessage[]>([]);
  const [activeSpotId, setActiveSpotId] = useState<string | null>(null);

  const contextLabel = context
    ? t("tripWorkspace.assistant.context", "Контекст: {{section}}", {
        section: t(context.titleKey, context.titleFallback),
      })
    : "";

  useEffect(() => {
    if (!context) return;
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content: t(context.welcomeKey, {
          tripName: trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка"),
          defaultValue: context.welcomeFallback,
        }),
      },
    ]);
    setActiveSpotId(null);
    clearAlesyaSpotlights();
  }, [context, t, trip?.name]);

  useEffect(() => {
    if (!open) {
      clearAlesyaSpotlights();
      setActiveSpotId(null);
    }
  }, [open]);

  useEffect(() => () => clearAlesyaSpotlights(), []);

  const highlightSpot = useCallback(
    (spotlightId: string) => {
      if (!context) return false;
      const spot = findSpotlight(context, spotlightId);
      if (!spot) return false;
      const ok = applyAlesyaSpotlight(spot);
      if (ok) setActiveSpotId(spotlightId);
      return ok;
    },
    [context]
  );

  const pushAssistantReply = useCallback(
    (text: string, spotlightId?: string) => {
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", content: text }]);
      if (spotlightId && context) {
        window.setTimeout(() => highlightSpot(spotlightId), 120);
      }
    },
    [context, highlightSpot]
  );

  const handleUserMessage = useCallback(
    (raw: string) => {
      if (!context) return;
      const text = raw.trim();
      if (!text) return;

      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: text }]);
      setDraft("");
      setTyping(true);

      window.setTimeout(() => {
        const reply = buildContextualReply(text, context, t);
        setTyping(false);
        pushAssistantReply(reply.text, reply.spotlightId);
      }, 480);
    },
    [context, pushAssistantReply, t]
  );

  const handleSpotClick = (spotlightId: string) => {
    if (!context) return;
    const spot = findSpotlight(context, spotlightId);
    if (!spot) return;
    highlightSpot(spotlightId);
    pushAssistantReply(t(spot.hintKey, spot.hintFallback));
  };

  if (!context) return null;

  const isMobile = mobile?.isMobile ?? false;
  const hideFab = isMobile && (mobile?.keyboardOpen || mobile?.moreOpen || open);

  return (
    <AlesyaWidget
      contextLabel={contextLabel}
      open={open}
      onOpenChange={setOpen}
      messages={messages}
      draft={draft}
      onDraftChange={setDraft}
      onSubmit={() => handleUserMessage(draft)}
      typing={typing}
      hideFab={hideFab}
      layout={isMobile ? "mobile" : "default"}
      panelId="trip-alesya-panel"
      quickPrompts={context.quickPrompts.map((prompt) => ({
        id: prompt.key,
        label: t(prompt.key, prompt.fallback),
        onClick: () => handleUserMessage(t(prompt.key, prompt.fallback)),
      }))}
      toolbar={
        <>
          {context.spotlights.map((spot) => (
            <button
              key={spot.id}
              type="button"
              className={cn(widgetStyles.chipBtn, activeSpotId === spot.id && widgetStyles.chipBtnActive)}
              onClick={() => handleSpotClick(spot.id)}
            >
              {t(spot.labelKey, spot.fallback)}
            </button>
          ))}
        </>
      }
    />
  );
}
