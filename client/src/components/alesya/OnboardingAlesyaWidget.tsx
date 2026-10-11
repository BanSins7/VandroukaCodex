"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlesyaWidget, type AlesyaWidgetMessage } from "@/components/alesya/AlesyaWidget";

interface OnboardingAlesyaWidgetProps {
  onboardingContext: Record<string, unknown>;
  hideFab?: boolean;
}

export function OnboardingAlesyaWidget({ onboardingContext, hideFab }: OnboardingAlesyaWidgetProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AlesyaWidgetMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState("");

  const stepLabel = String(onboardingContext.step ?? t("onboarding.stepLabelTripType"));

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{ id: "welcome", role: "assistant", content: t("onboarding.alesyaWelcome") }]);
    }
  }, [open, messages.length, t]);

  const handleSubmit = useCallback(async () => {
    const text = draft.trim();
    if (!text || loading) return;

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: text }]);
    setDraft("");
    setLoading(true);
    setTyping(true);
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
          context: { ...onboardingContext, language: i18n.language },
        }),
      });

      if (!res.ok || !res.body) throw new Error("API error");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      let buffer = "";
      let assistantStarted = false;
      const assistantId = `a-${Date.now()}`;

      const appendAssistantToken = (token: string) => {
        if (!token) return;
        fullText += token;
        if (!assistantStarted) {
          assistantStarted = true;
          setTyping(false);
          setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: fullText }]);
          return;
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: fullText } : m))
        );
      };

      const processLine = (line: string) => {
        if (!line.startsWith("data: ")) return;
        const data = line.slice(6).trim();
        if (!data || data === "[DONE]") return;
        try {
          const parsed = JSON.parse(data);
          appendAssistantToken(parsed.choices?.[0]?.delta?.content ?? "");
        } catch {
          // Skip malformed stream events; the next chunk may contain usable data.
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          if (buffer.trim()) processLine(buffer.trim());
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          processLine(line);
        }
      }

      if (!fullText.trim()) {
        throw new Error("Empty AI response");
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `fallback-${Date.now()}`,
          role: "assistant",
          content: t("onboarding.alesyaError"),
        },
      ]);
    } finally {
      setLoading(false);
      setTyping(false);
    }
  }, [draft, i18n.language, loading, messages, onboardingContext, t]);

  return (
    <AlesyaWidget
      contextLabel={stepLabel}
      open={open}
      onOpenChange={setOpen}
      messages={messages}
      draft={draft}
      onDraftChange={setDraft}
      onSubmit={() => void handleSubmit()}
      typing={typing}
      loading={loading}
      error={error}
      hideFab={hideFab}
      layout="onboarding"
      placeholder={t("onboarding.alesyaPlaceholder")}
      panelId="onboarding-alesya-panel"
    />
  );
}
