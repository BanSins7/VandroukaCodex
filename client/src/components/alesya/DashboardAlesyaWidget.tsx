"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlesyaWidget, type AlesyaWidgetMessage } from "@/components/alesya/AlesyaWidget";

interface DashboardAlesyaWidgetProps {
  view?: "trips" | "news" | "friends";
}

export function DashboardAlesyaWidget({ view = "trips" }: DashboardAlesyaWidgetProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AlesyaWidgetMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const viewLabels = {
    trips: t("alesya.context.trips", "Мои поездки"),
    news: t("alesya.context.news", "Новости"),
    friends: t("alesya.context.friends", "Друзья"),
  };

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: t(
            "alesya.dashboardWelcome",
            "Привет! Я Алеся. Помогу спланировать маршрут, бюджет, транспорт и подскажу, с чего начать."
          ),
        },
      ]);
    }
  }, [open, messages.length, t]);

  const sendMessage = useCallback(
    async (rawText?: string) => {
      const text = (rawText ?? draft).trim();
      if (!text || loading) return;

      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: text }]);
      setDraft("");
      setLoading(true);
      setError("");

      const history = messages
        .filter((m) => m.id !== "welcome")
        .map((m) => ({ role: m.role, content: m.content }));

      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            conversationHistory: history,
            context: { surface: "dashboard", view },
          }),
        });

        if (!res.ok || !res.body) throw new Error("API error");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullText = "";
        let buffer = "";
        const assistantId = `a-${Date.now()}`;

        setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "" }]);

        const processLine = (line: string) => {
          if (!line.startsWith("data: ")) return;
          const data = line.slice(6).trim();
          if (!data || data === "[DONE]") return;
          try {
            const parsed = JSON.parse(data);
            const token = parsed.choices?.[0]?.delta?.content ?? "";
            if (token) {
              fullText += token;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: fullText } : m))
              );
            }
          } catch {
            // skip malformed; next chunk may complete the line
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
          for (const line of lines) processLine(line);
        }
      } catch {
        setError(t("onboarding.alesyaError", "Не удалось получить ответ. Попробуйте ещё раз."));
      } finally {
        setLoading(false);
      }
    },
    [draft, loading, messages, t, view]
  );

  const quickPrompts = [
    t("alesya.prompt.planDays", "Спланировать 3 дня"),
    t("alesya.prompt.optimizeRoute", "Оптимизировать маршрут"),
    t("alesya.prompt.budget", "Идеи по бюджету"),
  ];

  return (
    <AlesyaWidget
      contextLabel={viewLabels[view]}
      open={open}
      onOpenChange={setOpen}
      messages={messages}
      draft={draft}
      onDraftChange={setDraft}
      onSubmit={() => void sendMessage()}
      loading={loading}
      error={error}
      avoidMobileBottomNav
      layout="default"
      panelId="dashboard-alesya-panel"
      quickPrompts={quickPrompts.map((label, index) => ({
        id: `q-${index}`,
        label,
        onClick: () => void sendMessage(label),
      }))}
    />
  );
}
