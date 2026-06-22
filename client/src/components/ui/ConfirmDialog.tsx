"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./ConfirmDialog.module.scss";

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={styles.dialogOverlay}
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className={styles.dialog}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.dialogIcon}>
              <AlertTriangle
                size={22}
                className={danger ? styles.dialogIconDanger : styles.dialogIconWarn}
              />
            </div>
            <h3 className={styles.dialogTitle}>{title}</h3>
            <p className={styles.dialogMessage}>{message}</p>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.dialogCancel} onClick={onCancel}>
                {cancelLabel ?? "Отмена"}
              </button>
              <button
                type="button"
                className={cn(styles.dialogConfirm, danger && styles.dialogConfirmDanger)}
                onClick={onConfirm}
              >
                {confirmLabel ?? "Подтвердить"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
