"use client";

import { ReactNode, useEffect, useId, useRef } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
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
  embedded?: boolean;
  hideHeader?: boolean;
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
  avoidMobileBottomNav = false,
  layout = "default",
  embedded = false,
  hideHeader = false,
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

  useEffect(() => {
    if (!open) return;

    let frame = 0;
    const scrollToLatest = (behavior: ScrollBehavior = "smooth") => {
      const node = scrollRef.current;
      if (!node) return;
      node.scrollTo({ top: node.scrollHeight, behavior });
    };

    frame = window.requestAnimationFrame(() => {
      scrollToLatest();
      window.requestAnimationFrame(() => scrollToLatest("auto"));
    });
    const timer = window.setTimeout(() => scrollToLatest(), 90);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [messages.length, typing, open]);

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
    isOnboarding && styles.rootOnboarding,
    embedded && styles.rootEmbedded,
  );

  return (
    <div className={rootClass}>
      {open && (isMobile || isOnboarding) && (
        <button
          type="button"
          className={styles.backdrop}
          aria-label={t("common.close")}
          onClick={() => onOpenChange(false)}
        />
      )}

      {open && (
        <aside
          id={panelId}
          className={cn(styles.panel, isMobile && styles.panelMobile, embedded && styles.panelEmbedded)}
          aria-label={t("tripWorkspace.assistant.title")}
        >
          {!hideHeader && (
            <header className={styles.panelHeader}>
              <AlesyaAvatar size={18} />
              <div className={styles.panelHeaderText}>
                <strong>{t("tripWorkspace.assistant.title")}</strong>
                <span>{contextLabel}</span>
              </div>
              {!embedded && (
                <button
                  type="button"
                  className={styles.panelCloseBtn}
                  onClick={() => onOpenChange(false)}
                  aria-label={t("common.close")}
                >
                  <X size={18} />
                </button>
              )}
            </header>
          )}

          {toolbar && <div className={styles.toolbar}>{toolbar}</div>}

          <div ref={scrollRef} className={styles.messages}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(styles.msg, msg.role === "user" && styles.msgUser)}
              >
                {msg.role === "assistant" && <AlesyaAvatar size={14} />}
                <div className={styles.messageContent}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {msg.content || (loading && msg.role === "assistant" ? "…" : "")}
                  </ReactMarkdown>
                </div>
              </div>
            ))}
            {typing && (
              <div className={cn(styles.msg, styles.msgTyping)}>
                <AlesyaAvatar size={14} />
                <div className={styles.messageContent}>
                  <span className={styles.typingDots} aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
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
              placeholder={placeholder ?? t("tripWorkspace.assistant.placeholder")}
              aria-label={placeholder ?? t("tripWorkspace.assistant.placeholder")}
              disabled={loading}
            />
            <button type="submit" disabled={loading || !draft.trim()} aria-label={t("common.send")}>
              <Send size={16} />
            </button>
          </form>
        </aside>
      )}

      {/*
        Floating Alesya FAB intentionally removed. Alesya remains available through
        trip chat mentions and inline onboarding route controls.
      */}
    </div>
  );
}
