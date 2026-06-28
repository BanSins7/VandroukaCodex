"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { X, Send, Bot, User, Loader2 } from "lucide-react";
import styles from "./OnboardingAlesya.module.scss";

export interface AlesyaMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface OnboardingAlesyaProps {
  open: boolean;
  onClose: () => void;
  onboardingContext: Record<string, unknown>;
}

const WELCOME_KEY = "onboarding.alesyaWelcome";

export function OnboardingAlesya({
  open,
  onClose,
  onboardingContext,
}: OnboardingAlesyaProps) {
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState<AlesyaMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{
        id: "welcome",
        role: "assistant",
        content: t(WELCOME_KEY),
      }]);
    }
  }, [open, messages.length, t]);

  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: AlesyaMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setError("");

    const history = messages
      .filter((m) => m.id !== "welcome")
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch("/api/ai/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          conversationHistory: history,
          context: {
            ...onboardingContext,
            language: i18n.language,
          },
        }),
      });

      if (!res.ok || !res.body) throw new Error("API error");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      const assistantId = `a-${Date.now()}`;

      setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "" }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") break;

          try {
            const parsed = JSON.parse(data);
            const token = parsed.choices?.[0]?.delta?.content ?? "";
            if (token) {
              fullText += token;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: fullText } : m
                )
              );
            }
          } catch {
            // skip
          }
        }
      }
    } catch {
      setError(t("onboarding.alesyaError"));
    } finally {
      setLoading(false);
    }
  }, [input, loading, messages, onboardingContext, i18n.language, t]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  if (!open) return null;

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <aside className={styles.panel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelTitleRow}>
            <div className={styles.alesyaAvatar}>A</div>
            <span className={styles.panelTitle}>{t("onboarding.alesyaTitle")}</span>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={t("onboarding.alesyaClose")}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.messages} ref={scrollRef}>
          {messages.map((msg) => (
            <div key={msg.id} className={`${styles.msg} ${msg.role === "user" ? styles.msgUser : styles.msgAssistant}`}>
              <div className={styles.msgAvatar}>
                {msg.role === "assistant" ? <Bot size={16} /> : <User size={16} />}
              </div>
              <div className={styles.msgBubble}>
                {msg.content || (loading && msg.role === "assistant" ? (
                  <span className={styles.typingDots}>
                    <span /><span /><span />
                  </span>
                ) : null)}
              </div>
            </div>
          ))}
          {loading && messages[messages.length - 1]?.role !== "assistant" && (
            <div className={`${styles.msg} ${styles.msgAssistant}`}>
              <div className={styles.msgAvatar}><Bot size={16} /></div>
              <div className={styles.msgBubble}>
                <span className={styles.typingDots}><span /><span /><span /></span>
              </div>
            </div>
          )}
          {error && <div className={styles.errorMsg}>{error}</div>}
        </div>

        <div className={styles.inputRow}>
          <input
            ref={inputRef}
            type="text"
            className={styles.input}
            placeholder={t("onboarding.alesyaPlaceholder")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
          />
          <button
            type="button"
            className={styles.sendBtn}
            onClick={handleSend}
            disabled={loading || !input.trim()}
            aria-label={t("onboarding.alesyaSend")}
          >
            {loading ? <Loader2 size={18} className={styles.spin} /> : <Send size={18} />}
          </button>
        </div>
      </aside>
    </>
  );
}
