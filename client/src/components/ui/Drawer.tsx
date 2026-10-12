"use client";

import { ReactNode, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";
import styles from "./Drawer.module.scss";
import { useTranslation } from "react-i18next";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  side?: "left" | "right" | "bottom";
  size?: "sm" | "md" | "lg";
  closeOnOverlay?: boolean;
  closeOnEscape?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  side = "right",
  size = "md",
  closeOnOverlay = true,
  closeOnEscape = true,
  footer,
  children,
  className,
  bodyClassName,
}: DrawerProps) {
  const { t } = useTranslation();
  const drawerRef = useRef<HTMLDivElement>(null);

  const titleId = useId();
  useAccessibleOverlay({ open, onClose, closeOnEscape, containerRef: drawerRef });

  if (!open) return null;

  return createPortal(
    <div className={styles.overlay} role="presentation" onClick={closeOnOverlay ? onClose : undefined}>
      <div
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={!title ? "BELTRIP panel" : undefined}
        className={cn(
          styles.drawer,
          styles[side],
          styles[`size-${size}`],
          className
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className={styles.header}>
            <div className={styles.titleBlock}>
              <div id={titleId} className={styles.title}>{title}</div>
              {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
            </div>
            <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t("common.close")}>
              <X size={16} />
            </button>
          </div>
        )}
        <div className={cn(styles.body, bodyClassName)}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>,
    document.body
  );
}
