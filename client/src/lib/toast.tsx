import { type CSSProperties } from "react";
import toast, { Toaster as HotToaster, ToastBar, type ToasterProps } from "react-hot-toast";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

/**
 * Toast system — themed via CSS variables so that both light and dark
 * palettes are honored without a second config. Keeps toasts compact and
 * neutral (no giant glowing pills).
 */

const BASE_STYLE: CSSProperties = {
  background: "var(--c-surface-raised)",
  color: "var(--c-text)",
  border: "1px solid var(--c-border)",
  boxShadow: "var(--shadow-md)",
  padding: "10px 14px",
  borderRadius: 10,
  fontSize: 13,
  fontWeight: 500,
  letterSpacing: "-0.01em",
  maxWidth: 360,
};

const CLOSE_BTN: CSSProperties = {
  flexShrink: 0,
  width: 20,
  height: 20,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  background: "none",
  border: "none",
  borderRadius: 6,
  color: "var(--c-text-faint)",
  cursor: "pointer",
  padding: 0,
  marginLeft: 4,
};

export const Toaster = (props: Partial<ToasterProps> = {}) => {
  const { t } = useTranslation();
  return (
  <HotToaster
    position="bottom-right"
    gutter={8}
    toastOptions={{
      duration: 3200,
      style: BASE_STYLE,
      success: {
        iconTheme: { primary: "var(--c-success)", secondary: "var(--c-success-soft)" },
      },
      error: {
        iconTheme: { primary: "var(--c-danger)", secondary: "var(--c-danger-soft)" },
      },
      loading: {
        iconTheme: { primary: "var(--c-brand)", secondary: "var(--c-brand-soft)" },
      },
    }}
    {...props}
  >
    {(toastItem) => (
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0, right: 0.5 }}
        onDragEnd={(_, info) => {
          if (info.offset.x > 50) toast.dismiss(toastItem.id);
        }}
        style={{ display: "flex", alignItems: "center" }}
      >
        <ToastBar toast={toastItem} style={toastItem.style as CSSProperties}>
          {({ icon, message }) => (
            <>
              {icon}
              {message}
              {toastItem.type !== "loading" && (
                <button
                  type="button"
                  style={CLOSE_BTN}
                  onClick={() => toast.dismiss(toastItem.id)}
                  aria-label={t("notifications.close")}
                >
                  <X size={12} />
                </button>
              )}
            </>
          )}
        </ToastBar>
      </motion.div>
    )}
  </HotToaster>
  );
};

export const showToast = {
  success: (message: string) => toast.success(message),
  error: (message: string) => toast.error(message),
  info: (message: string) => toast(message, { icon: "ℹ️" }),
  loading: (message: string) => toast.loading(message),
  dismiss: (id?: string) => (id ? toast.dismiss(id) : toast.dismiss()),
  promise: <T,>(
    promise: Promise<T>,
    messages: { loading: string; success: string; error: string }
  ) => toast.promise(promise, messages),
};
