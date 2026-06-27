"use client";

import { Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  applyAlesyaSpotlight,
  buildContextualReply,
  clearAlesyaSpotlights,
  findSpotlight,
  getTripAlesyaContext,
  getTripSectionFromPath,
  type TripAlesyaSectionContext,
} from "@/lib/tripAlesyaContext";
import { cn } from "@/lib/utils";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { useTripsStore } from "@/store/tripsStore";
import styles from "./TripAlesyaAssistant.module.scss";

interface AssistantMessage {
  id: string;
  role: "alesya" | "user";
  text: string;
}

interface TripAlesyaAssistantProps {
  tripId: string;
}

function AlesyaAvatar({ size = 16 }: { size?: number }) {
  return (
    <span className={styles.avatar} aria-hidden>
      <Sparkles size={size} strokeWidth={2} />
    </span>
  );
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
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [activeSpotId, setActiveSpotId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const resetConversation = useCallback(
    (ctx: TripAlesyaSectionContext) => {
      setMessages([
        {
          id: "welcome",
          role: "alesya",
          text: t(ctx.welcomeKey, {
            tripName: trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка"),
            defaultValue: ctx.welcomeFallback,
          }),
        },
      ]);
    },
    [t, trip?.name]
  );

  useEffect(() => {
    if (!context) return;
    resetConversation(context);
    setActiveSpotId(null);
    clearAlesyaSpotlights();
  }, [context, resetConversation]);

  useEffect(() => {
    if (!open) {
      clearAlesyaSpotlights();
      setActiveSpotId(null);
    }
  }, [open]);

  useEffect(() => {
    return () => clearAlesyaSpotlights();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing, open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const toggleOpen = useCallback(() => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => inputRef.current?.focus(), 200);
      }
      return next;
    });
  }, []);

  const highlightSpot = useCallback(
    (spotlightId: string, ctx: TripAlesyaSectionContext = context!) => {
      const spot = findSpotlight(ctx, spotlightId);
      if (!spot) return false;
      const ok = applyAlesyaSpotlight(spot);
      if (ok) setActiveSpotId(spotlightId);
      return ok;
    },
    [context]
  );

  const pushAlesyaReply = useCallback(
    (text: string, spotlightId?: string) => {
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "alesya", text }]);
      if (spotlightId && context) {
        window.setTimeout(() => highlightSpot(spotlightId, context), 120);
      }
    },
    [context, highlightSpot]
  );

  const handleUserMessage = useCallback(
    (raw: string) => {
      if (!context) return;
      const text = raw.trim();
      if (!text) return;

      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text }]);
      setDraft("");
      setTyping(true);

      window.setTimeout(() => {
        const reply = buildContextualReply(text, context, t);
        setTyping(false);
        pushAlesyaReply(reply.text, reply.spotlightId);
      }, 480);
    },
    [context, pushAlesyaReply, t]
  );

  const handleSpotClick = (spotlightId: string) => {
    if (!context) return;
    const spot = findSpotlight(context, spotlightId);
    if (!spot) return;
    highlightSpot(spotlightId);
    pushAlesyaReply(t(spot.hintKey, spot.hintFallback));
  };

  if (!context) return null;

  const isMobile = mobile?.isMobile ?? false;
  const hideFab = isMobile && (mobile?.keyboardOpen || mobile?.moreOpen || open);

  const panelContent = (
    <>
      <header className={styles.panelHeader}>
        <AlesyaAvatar size={18} />
        <div className={styles.panelHeaderText}>
          <strong>{t("tripWorkspace.assistant.title", "Алеся")}</strong>
          <span>
            {t("tripWorkspace.assistant.context", "Контекст: {{section}}", {
              section: t(context.titleKey, context.titleFallback),
            })}
          </span>
        </div>
        {isMobile && (
          <button
            type="button"
            className={styles.panelCloseBtn}
            onClick={() => setOpen(false)}
            aria-label={t("common.close", "Закрыть")}
          >
            <X size={18} />
          </button>
        )}
      </header>

      <div className={styles.spotlights} role="toolbar" aria-label={t("tripWorkspace.assistant.spotlights", "Подсказки по интерфейсу")}>
        {context.spotlights.map((spot) => (
          <button
            key={spot.id}
            type="button"
            className={cn(styles.spotBtn, activeSpotId === spot.id && styles.spotBtnActive)}
            onClick={() => handleSpotClick(spot.id)}
          >
            {t(spot.labelKey, spot.fallback)}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className={styles.messages}>
        {messages.map((msg) => (
          <div key={msg.id} className={cn(styles.msg, msg.role === "user" && styles.msgUser)}>
            {msg.role === "alesya" && <AlesyaAvatar size={14} />}
            <p>{msg.text}</p>
          </div>
        ))}
        {typing && (
          <div className={cn(styles.msg, styles.msgTyping)}>
            <AlesyaAvatar size={14} />
            <p>{t("tripWorkspace.chat.alesyaTyping", "Алеся печатает…")}</p>
          </div>
        )}
      </div>

      <div className={styles.quickRow}>
        {context.quickPrompts.map((prompt) => (
          <button
            key={prompt.key}
            type="button"
            className={styles.quickBtn}
            onClick={() => handleUserMessage(t(prompt.key, prompt.fallback))}
          >
            {t(prompt.key, prompt.fallback)}
          </button>
        ))}
      </div>

      <form
        className={styles.inputRow}
        onSubmit={(e) => {
          e.preventDefault();
          handleUserMessage(draft);
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("tripWorkspace.assistant.placeholder", "Спросите про эту страницу…")}
          aria-label={t("tripWorkspace.assistant.placeholder", "Спросите про эту страницу…")}
        />
        <button type="submit" disabled={!draft.trim()} aria-label={t("common.send", "Отправить")}>
          <Send size={16} />
        </button>
      </form>
    </>
  );

  return (
    <div className={cn(styles.root, isMobile && styles.rootMobile)}>
      {open && isMobile && (
        <button
          type="button"
          className={styles.sheetBackdrop}
          aria-label={t("common.close", "Закрыть")}
          onClick={() => setOpen(false)}
        />
      )}

      {open && (
        <aside
          id="trip-alesya-panel"
          className={cn(styles.panel, isMobile && styles.panelMobile)}
          aria-label={t("tripWorkspace.assistant.title", "Алеся — помощник")}
        >
          {panelContent}
        </aside>
      )}

      {!hideFab && (
        <button
          type="button"
          className={cn(styles.fab, open && styles.fabOpen)}
          onClick={toggleOpen}
          aria-expanded={open}
          aria-controls={open ? "trip-alesya-panel" : undefined}
          aria-label={
            open
              ? t("common.close", "Закрыть")
              : t("tripWorkspace.assistant.open", "Открыть помощника Алею")
          }
        >
          {open ? <X size={22} strokeWidth={2} /> : <Sparkles size={22} strokeWidth={2} />}
        </button>
      )}
    </div>
  );
}
