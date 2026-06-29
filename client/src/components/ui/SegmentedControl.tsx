"use client";

import { forwardRef, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./SegmentedControl.module.scss";

export interface SegmentedControlOption {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
}

export const SegmentedControl = forwardRef<HTMLDivElement, SegmentedControlProps>(
  function SegmentedControl(
    { options, value, onChange, size = "md", fullWidth, className },
    ref
  ) {
    return (
      <div
        ref={ref}
        className={cn(
          styles.wrapper,
          styles[size],
          fullWidth && styles.fullWidth,
          className
        )}
        role="radiogroup"
      >
        {options.map((opt) => {
          const isActive = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isActive}
              disabled={opt.disabled}
              className={cn(styles.segment, isActive && styles.active)}
              onClick={() => onChange(opt.value)}
            >
              {opt.icon && <span className={styles.icon}>{opt.icon}</span>}
              <span className={styles.label}>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }
);
