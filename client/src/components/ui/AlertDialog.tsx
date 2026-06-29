import { ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./AlertDialog.module.scss";
import { Button, type ButtonProps } from "./Button";

export interface AlertDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "brand";
  size?: "sm" | "md";
  loading?: boolean;
  className?: string;
}

export function AlertDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "brand",
  size = "sm",
  loading,
  className,
}: AlertDialogProps) {
  if (!open) return null;

  const confirmVariant: ButtonProps["variant"] =
    variant === "danger" ? "danger" : "primary";

  return (
    <div className={styles.overlay} onClick={onClose} role="dialog" aria-modal="true">
      <div
        className={cn(styles.dialog, styles[`size-${size}`], className)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.title}>{title}</div>
        {description && <div className={styles.description}>{description}</div>}
        <div className={styles.actions}>
          <Button variant="ghost" size="md" onClick={onClose}>
            {cancelLabel}
          </Button>
          {onConfirm && (
            <Button variant={confirmVariant} size="md" onClick={onConfirm} isLoading={loading}>
              {confirmLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
