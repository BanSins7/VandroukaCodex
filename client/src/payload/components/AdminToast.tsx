"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type ToastState = { message: string; version: number } | null;

/** A repeated identical error refreshes the existing toast instead of stacking it. */
export function useAdminToast() {
  const [toast, setToast] = useState<ToastState>(null);
  const showToast = (message: string) => {
    if (message.trim()) setToast((previous) => ({ message, version: (previous?.version ?? 0) + 1 }));
  };
  const dismissToast = () => setToast(null);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(id);
  }, [toast]);
  return { toast, showToast, dismissToast };
}

export function AdminToast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  if (!toast) return null;
  if (typeof document === "undefined") return null;
  return createPortal(<div className="vandrouka-admin-toast" role="alert" aria-live="assertive" aria-atomic="true">
    <span>{toast.message}</span>
    <button type="button" onClick={onClose} aria-label="Закрыть уведомление">×</button>
  </div>, document.body);
}
