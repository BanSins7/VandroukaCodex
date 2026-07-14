"use client";

import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";

const STORAGE_KEY = "vandrouka.cookie-consent";

function saveConsent(value: "accepted" | "declined") {
  localStorage.setItem(STORAGE_KEY, value);
  window.dispatchEvent(new Event("vandrouka:cookie-consent"));
}

export function CookieConsent() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "accepted" || stored === "declined") return;
    setVisible(true);
  }, []);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label={t("cookie.title")}
      style={{
        position: "fixed",
        bottom: 16,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 99999,
        maxWidth: 480,
        width: "calc(100vw - 32px)",
        padding: "14px 18px",
        borderRadius: 12,
        background: "var(--c-map-control-bg)",
        border: "1px solid var(--c-map-control-border)",
        boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
        backdropFilter: "blur(12px)",
        fontSize: 13,
        lineHeight: 1.5,
        color: "var(--c-map-control-text)",
        display: "flex",
        alignItems: "center",
        gap: 14,
        fontFamily: "inherit",
      }}
    >
      <span style={{ flex: 1 }}>{t("cookie.text")}</span>
      <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => {
            saveConsent("accepted");
            setVisible(false);
          }}
          style={{
            padding: "7px 16px",
            borderRadius: 8,
            border: "none",
            background: "var(--c-brand)",
            color: "var(--c-text-inverse)",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            lineHeight: 1,
          }}
        >
          {t("cookie.accept")}
        </button>
        <button
          type="button"
          onClick={() => {
            saveConsent("declined");
            setVisible(false);
          }}
          aria-label={t("cookie.dismiss")}
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            border: "1px solid var(--c-map-control-border)",
            background: "transparent",
            color: "var(--c-map-control-text)",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
