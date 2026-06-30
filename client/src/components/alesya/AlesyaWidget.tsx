"use client";

import { ReactNode, useCallback, useEffect, useId, useRef } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import styles from "./AlesyaWidget.module.scss";

export interface AlesyaWidgetMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export interface AlesyaQuickPrompt {
  id: string;
  label: string;
  onClick: () => void;
}

export interface AlesyaWidgetProps {
  contextLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messages: AlesyaWidgetMessage[];
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  typing?: boolean;
  loading?: boolean;
  error?: string;
  quickPrompts?: AlesyaQuickPrompt[];
  toolbar?: ReactNode;
  hideFab?: boolean;
  avoidMobileBottomNav?: boolean;
  layout?: "default" | "mobile" | "onboarding";
  placeholder?: string;
  panelId?: string;
}

function AlesyaAvatar({ size = 16 }: { size?: number }) {
  return (
    <span className={styles.avatar} aria-hidden>
      <Sparkles size={size} strokeWidth={2} />
    </span>
  );
}

export function AlesyaWidget({
  contextLabel,
  open,
  onOpenChange,
  messages,
  draft,
  onDraftChange,
  onSubmit,
  typing = false,
  loading = false,
  error,
  quickPrompts,
  toolbar,
  hideFab = false,
  avoidMobileBottomNav = false,
  layout = "default",
  placeholder,
  panelId: panelIdProp,
}: AlesyaWidgetProps) {
  const { t } = useTranslation();
  const autoId = useId();
  const panelId = panelIdProp ?? `alesya-panel-${autoId}`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isMobile = layout === "mobile";
  const isOnboarding = layout === "onboarding";

  const toggleOpen = useCallback(() => {
    onOpenChange(!open);
    if (!open) {
      window.setTimeout(() => inputRef.current?.focus(), 200);
    }
  }, [onOpenChange, open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange, open]);

  const rootClass = cn(
    styles.root,
    avoidMobileBottomNav && styles.rootAvoidMobileBottomNav,
    isMobile && styles.rootMobile,
    isOnboarding && styles.rootOnboarding
  );

  return (
    <div className={rootClass}>
      {open && (isMobile || isOnboarding) && (
        <button
          type="button"
          className={styles.backdrop}
          aria-label={t("common.close", "Закрыть")}
          onClick={() => onOpenChange(false)}
        />
      )}

      {open && (
        <aside
          id={panelId}
          className={cn(styles.panel, isMobile && styles.panelMobile)}
          aria-label={t("tripWorkspace.assistant.title", "Алеся — помощник")}
        >
          <header className={styles.panelHeader}>
            <AlesyaAvatar size={18} />
            <div className={styles.panelHeaderText}>
              <strong>{t("tripWorkspace.assistant.title", "Алеся")}</strong>
              <span>{contextLabel}</span>
            </div>
            <button
              type="button"
              className={styles.panelCloseBtn}
              onClick={() => onOpenChange(false)}
              aria-label={t("common.close", "Закрыть")}
            >
              <X size={18} />
            </button>
          </header>

          {toolbar && <div className={styles.toolbar}>{toolbar}</div>}

          <div ref={scrollRef} className={styles.messages}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(styles.msg, msg.role === "user" && styles.msgUser)}
              >
                {msg.role === "assistant" && <AlesyaAvatar size={14} />}
                <p>{msg.content || (loading && msg.role === "assistant" ? "…" : "")}</p>
              </div>
            ))}
            {typing && (
              <div className={cn(styles.msg, styles.msgTyping)}>
                <AlesyaAvatar size={14} />
                <p>
                  <span className={styles.typingDots} aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                </p>
              </div>
            )}
            {error && <div className={styles.errorMsg}>{error}</div>}
          </div>

          {quickPrompts && quickPrompts.length > 0 && (
            <div className={styles.quickRow}>
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt.id}
                  type="button"
                  className={styles.quickBtn}
                  onClick={prompt.onClick}
                >
                  {prompt.label}
                </button>
              ))}
            </div>
          )}

          <form
            className={styles.inputRow}
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit();
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              placeholder={placeholder ?? t("tripWorkspace.assistant.placeholder", "Спросите про эту страницу…")}
              aria-label={placeholder ?? t("tripWorkspace.assistant.placeholder", "Спросите про эту страницу…")}
              disabled={loading}
            />
            <button type="submit" disabled={loading || !draft.trim()} aria-label={t("common.send", "Отправить")}>
              <Send size={16} />
            </button>
          </form>
        </aside>
      )}

      {!hideFab && (
        <button
          type="button"
          className={cn(styles.fab, open && styles.fabOpen)}
          onClick={toggleOpen}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={
            open
              ? t("common.close", "Закрыть")
              : t("tripWorkspace.assistant.open", "Открыть помощника Алею")
          }
        >
          {open ? <X size={22} strokeWidth={2} /> : <Sparkles size={22} strokeWidth={2} />}
          {!open && <span className={styles.fabDot} aria-hidden />}
        </button>
      )}
    </div>
  );
}
