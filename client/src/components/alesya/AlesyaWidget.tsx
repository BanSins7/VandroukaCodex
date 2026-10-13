"use client";

import { ReactNode, useEffect, useId, useRef } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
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
  const panelRef = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollPinnedRef = useRef(true);
  const wasOpenRef = useRef(false);
  useAccessibleOverlay({
    open: open && !embedded,
    containerRef: panelRef,
    onClose: () => onOpenChange(false),
  });

  const isMobile = layout === "mobile";
  const isOnboarding = layout === "onboarding";

  // The virtual keyboard shrinks the visual viewport without reliably changing
  // CSS viewport units on iOS. Inset only floating panels; embedded panels
  // must continue participating in their parent flex layout.
  useEffect(() => {
    if (!open || embedded) return;
    const root = rootRef.current;
    if (!root) return;
    const viewport = window.visualViewport;
    const update = () => {
      const inset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      root.style.setProperty("--alesya-keyboard-inset", `${Math.round(inset)}px`);
    };
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      root.style.removeProperty("--alesya-keyboard-inset");
    };
  }, [open, embedded]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }

    const firstOpen = !wasOpenRef.current;
    wasOpenRef.current = true;
    // Do not pull the user away from an earlier answer while they are reading.
    if (!firstOpen && !scrollPinnedRef.current) return;

    const scrollToLatest = () => {
      const node = scrollRef.current;
      if (node) node.scrollTop = node.scrollHeight;
    };
    const frame = window.requestAnimationFrame(scrollToLatest);
    const timer = window.setTimeout(scrollToLatest, 90);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [messages.length, typing, open]);

  const rootClass = cn(
    styles.root,
    avoidMobileBottomNav && styles.rootAvoidMobileBottomNav,
    isMobile && styles.rootMobile,
    isOnboarding && styles.rootOnboarding,
    embedded && styles.rootEmbedded,
  );

  return (
    <div ref={rootRef} className={rootClass}>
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
          ref={panelRef}
          id={panelId}
          role={embedded ? "region" : "dialog"}
          aria-modal={!embedded ? true : undefined}
          tabIndex={!embedded ? -1 : undefined}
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

          <div
            ref={scrollRef}
            className={styles.messages}
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            aria-label={t("tripWorkspace.assistant.title")}
            onScroll={(event) => {
              const node = event.currentTarget;
              scrollPinnedRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
            }}
          >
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
            {error && <div className={styles.errorMsg} role="alert">{error}</div>}
          </div>

          {quickPrompts && quickPrompts.length > 0 && (
            <div className={styles.quickRow}>
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt.id}
                  type="button"
                  className={styles.quickBtn}
                  onClick={() => {
                    scrollPinnedRef.current = true;
                    prompt.onClick();
                  }}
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
              scrollPinnedRef.current = true;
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
              enterKeyHint="send"
              autoComplete="off"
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
