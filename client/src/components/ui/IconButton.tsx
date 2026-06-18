import { forwardRef, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./IconButton.module.scss";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "outline";
  label: string;          // required for a11y
  showDot?: boolean;
  active?: boolean;
}

/**
 * IconButton — for toolbar / chrome actions. Includes accessible label,
 * optional notification dot, compact 28/32/36 sizes.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    { icon, size = "md", variant = "ghost", label, showDot, active, className, ...rest },
    ref
  ) {
    return (
      <button
        ref={ref}
        aria-label={label}
        title={label}
        aria-pressed={active ? true : undefined}
        className={cn(
          styles.iconBtn,
          styles[size],
          variant === "outline" && styles.outline,
          active && styles.active,
          className
        )}
        {...rest}
      >
        {icon}
        {showDot && <span className={styles.dot} aria-hidden />}
      </button>
    );
  }
);
