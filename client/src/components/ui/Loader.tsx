"use client";

import { HTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";
import styles from "./Loader.module.scss";

export type LoaderSize = "sm" | "md" | "lg";

export interface LoaderProps extends HTMLAttributes<HTMLDivElement> {
  size?: LoaderSize;
  label?: string;
  /** Visually hidden label for screen readers when no visible label is shown. */
  ariaLabel?: string;
  fullPage?: boolean;
  inline?: boolean;
}

export function Loader({
  size = "md",
  label,
  ariaLabel,
  fullPage = false,
  inline = false,
  className,
  ...rest
}: LoaderProps) {
  const { t } = useTranslation();
  const showVisibleLabel = Boolean(label);
  const accessibleLabel = ariaLabel ?? t("common.loading");

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={showVisibleLabel ? undefined : accessibleLabel}
      className={cn(
        styles.root,
        fullPage && styles.fullPage,
        inline && styles.inline,
        className
      )}
      {...rest}
    >
      <span className={cn(styles.spinner, styles[size])} aria-hidden />
      {showVisibleLabel ? (
        <p className={styles.label}>{label}</p>
      ) : (
        <span className={styles.srOnly}>{accessibleLabel}</span>
      )}
    </div>
  );
}
