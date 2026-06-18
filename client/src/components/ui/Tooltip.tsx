import { ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Tooltip.module.scss";

export interface TooltipProps {
  content: ReactNode;
  placement?: "top" | "bottom";
  children: ReactNode;
  className?: string;
}

/**
 * Tooltip — pure CSS hover/focus. No JS, no portals. For richer cases (long
 * content, keyboard-only) use the Modal or a popover instead.
 */
export function Tooltip({ content, placement = "top", children, className }: TooltipProps) {
  return (
    <span className={cn(styles.wrapper, className)}>
      {children}
      <span role="tooltip" className={cn(styles.tip, styles[placement])}>
        {content}
      </span>
    </span>
  );
}
