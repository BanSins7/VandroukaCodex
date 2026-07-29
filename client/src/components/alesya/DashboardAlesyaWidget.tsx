"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlesyaWidget, type AlesyaWidgetMessage } from "@/components/alesya/AlesyaWidget";
import { useAuthStore } from "@/store/authStore";

interface DashboardAlesyaWidgetProps {
  view?: "trips" | "news" | "friends" | "assistant";
  embedded?: boolean;
}

export function DashboardAlesyaWidget({ view = "trips", embedded = false }: DashboardAlesyaWidgetProps) {
  const { t } = useTranslation();
  const userId = useAuthStore((state) => state.user?.id ?? "guest");
  const [open, setOpen] = useState(embedded);
  const [messages, setMessages] = useState<AlesyaWidgetMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const storageKey = `vandrouka-alesya-private:${userId}`;
  const [historyLoadedFor, setHistoryLoadedFor] = useState(embedded ? "" : storageKey);

  const viewLabels = {
    trips: t("alesya.context.trips"),
    news: t("alesya.context.news"),
    friends: t("alesya.context.friends"),
    assistant: t("alesya.context.private"),
  };

  useEffect(() => {
    if (!embedded || typeof window === "undefined") return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved) && saved.length > 0) {
        setMessages(saved.slice(-100));
      } else {
        setMessages([{ id: "welcome", role: "assistant", content: t("alesya.dashboardWelcome") }]);
      }
    } catch {
      setMessages([{ id: "welcome", role: "assistant", content: t("alesya.dashboardWelcome") }]);
    }
    setHistoryLoadedFor(storageKey);
  }, [embedded, storageKey, t]);

  useEffect(() => {
    if (!embedded || historyLoadedFor !== storageKey || typeof window === "undefined" || messages.length === 0) return;
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(messages.slice(-100)),
    );
  }, [embedded, historyLoadedFor, messages, storageKey]);

  useEffect(() => {
    if (!embedded && open && messages.length === 0) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: t(
            "alesya.dashboardWelcome"
          ),
        },
      ]);
    }
  }, [embedded, open, messages.length, t]);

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
        setError(t("onboarding.alesyaError"));
      } finally {
        setLoading(false);
      }
    },
    [draft, loading, messages, t, view]
  );

  const quickPrompts = [
    t("alesya.prompt.planDays"),
    t("alesya.prompt.optimizeRoute"),
    t("alesya.prompt.budget"),
  ];

  return (
    <AlesyaWidget
      contextLabel={viewLabels[view]}
      open={open}
      onOpenChange={embedded ? () => undefined : setOpen}
      messages={messages}
      draft={draft}
      onDraftChange={setDraft}
      onSubmit={() => void sendMessage()}
      loading={loading}
      error={error}
      avoidMobileBottomNav
      layout="default"
      embedded={embedded}
      panelId="dashboard-alesya-panel"
      quickPrompts={quickPrompts.map((label, index) => ({
        id: `q-${index}`,
        label,
        onClick: () => void sendMessage(label),
      }))}
    />
  );
}
