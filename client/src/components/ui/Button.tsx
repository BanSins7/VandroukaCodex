import { forwardRef, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Button.module.scss";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "dangerGhost";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  block?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

/**
 * Button — compact, production-feel. Not "giant rounded CTA".
 * Sizes align with real SaaS tooling (28 / 34 / 40 px).
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    isLoading,
    block,
    leftIcon,
    rightIcon,
    children,
    className,
    disabled,
    type = "button",
    ...rest
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      className={cn(
        styles.btn,
        styles[variant],
        styles[size],
        block && styles.block,
        isLoading && styles.loading,
        className
      )}
      {...rest}
    >
      {isLoading && <span className={styles.spinner} aria-hidden />}
      <span className={styles.content}>
        {leftIcon}
        {children}
        {rightIcon}
      </span>
    </button>
  );
});
