import { HTMLAttributes } from "react";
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
  ariaLabel = "Загрузка",
  fullPage = false,
  inline = false,
  className,
  ...rest
}: LoaderProps) {
  const showVisibleLabel = Boolean(label);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={showVisibleLabel ? undefined : ariaLabel}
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
        <span className={styles.srOnly}>{ariaLabel}</span>
      )}
    </div>
  );
}
