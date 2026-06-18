import { forwardRef, HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";
import styles from "./Card.module.scss";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
  elevation?: "flat" | "raised" | "pop";
  interactive?: boolean;
  muted?: boolean;
  as?: keyof HTMLElementTagNameMap;
}

/**
 * Card — the single surface primitive. Compact by default, no huge rounding.
 * For clickable cards, pass `interactive` and a role/onClick.
 */
export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { padding = "md", elevation = "flat", interactive, muted, className, children, as, ...rest },
  ref
) {
  const Tag = (as ?? "div") as any;
  return (
    <Tag
      ref={ref}
      className={cn(
        styles.card,
        styles[`padding-${padding}`],
        styles[`elevation-${elevation}`],
        interactive && styles.interactive,
        muted && styles.muted,
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
});

export function CardHeader({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.header, className)}>{children}</div>;
}
export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.body, className)}>{children}</div>;
}
export function CardFooter({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.footer, className)}>{children}</div>;
}
