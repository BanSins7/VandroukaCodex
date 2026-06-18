import { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Badge.module.scss";

export type BadgeTone =
  | "neutral"
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "solidBrand"
  | "solidSuccess"
  | "solidDanger";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  size?: "sm" | "md" | "lg";
  dot?: boolean;
  children?: ReactNode;
  className?: string;
}

export function Badge({
  tone = "neutral",
  size = "md",
  dot,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={cn(styles.badge, styles[tone], size !== "md" && styles[size], className)}
      {...rest}
    >
      {dot && <span className={styles.dot} aria-hidden />}
      {children}
    </span>
  );
}
