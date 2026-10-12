"use client";

import { ReactNode, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";
import styles from "./Modal.module.scss";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  closeOnOverlay?: boolean;
  closeOnEscape?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  hideCloseButton?: boolean;
  className?: string;
  bodyClassName?: string;
  headerClassName?: string;
  footerClassName?: string;
}

/**
 * Modal — accessible, portal-based. Escape + overlay-click-to-close,
 * focus trap (lightweight), mobile bottom-sheet on small viewports.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  closeOnOverlay = true,
  closeOnEscape = true,
  footer,
  children,
  hideCloseButton,
  className,
  bodyClassName,
  headerClassName,
  footerClassName,
}: ModalProps) {
  const { t } = useTranslation();
  const modalRef = useRef<HTMLDivElement>(null);

  const titleId = useId();
  useAccessibleOverlay({ open, onClose, closeOnEscape, containerRef: modalRef });

  if (!open) return null;

  return createPortal(
    <div
      className={styles.overlay}
      onClick={closeOnOverlay ? onClose : undefined}
      role="presentation"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={!title ? "BELTRIP dialog" : undefined}
        className={cn(styles.modal, styles[`size-${size}`], className)}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || !hideCloseButton) && (
          <div className={cn(styles.header, headerClassName)}>
            <div className={styles.titleBlock}>
              {title && <div id={titleId} className={styles.title}>{title}</div>}
              {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                className={styles.closeBtn}
                onClick={onClose}
                aria-label={t("common.close")}
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
        <div className={cn(styles.body, bodyClassName)}>{children}</div>
        {footer && <div className={cn(styles.footer, footerClassName)}>{footer}</div>}
      </div>
    </div>,
    document.body
  );
}
