"use client";

import { cn } from "@/lib/utils";
import styles from "./ProgressBar.module.scss";

export interface ProgressBarProps {
  value: number;
  max?: number;
  className?: string;
  showLabel?: boolean;
  size?: "sm" | "md" | "lg";
}

export function ProgressBar({
  value,
  max = 100,
  className,
  showLabel = false,
  size = "md",
}: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, (value / max) * 100));

  return (
    <div className={cn(styles.container, styles[size], className)}>
      <div
        className={cn(styles.fill, styles[`fill${size}`])}
        style={{ width: `${percent}%` }}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
      />
      {showLabel && (
        <span className={styles.label}>{Math.round(percent)}%</span>
      )}
    </div>
  );
}
