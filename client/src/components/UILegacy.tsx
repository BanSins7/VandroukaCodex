// ============================================================================
// Backward-compatible re-exports.
// The old `UI.tsx` hosted Button + Card. We've relocated the design system
// to `./ui/` with a richer surface. This file aliases the old API to the
// new one so existing imports like `import { Button, Card } from "./UI"`
// continue to work during the migration.
//
// For new code, prefer:  import { Button, Card } from "./ui";
// ============================================================================

import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import {
  Button as UIButton,
  type ButtonProps as NewButtonProps,
  Card as UICard,
  type CardProps as NewCardProps,
} from "./ui";

// Note: Badge, Switch, Avatar, IconButton should be imported directly from "./ui"
// We no longer re-export them here to avoid circular dependencies

// ---- Legacy Button mapping -------------------------------------------------
// Old variants: "primary" | "secondary" | "outline" | "ghost"
// Old sizes:    "sm" | "md" | "lg"
// New API matches 1:1, only added "danger" / "dangerGhost" — safe passthrough.

type LegacyVariant = "primary" | "secondary" | "outline" | "ghost";

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: LegacyVariant;
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
  children: ReactNode;
  [key: string]: any;
}

/**
 * @deprecated import from "./ui" instead.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", children, className, isLoading, ...rest },
  ref
) {
  // Drop motion-only props the old component accepted ("whileHover", etc.)
  // if they sneak in via spread.
  const cleaned: Record<string, any> = { ...rest };
  delete cleaned.whileHover;
  delete cleaned.whileTap;

  return (
    <UIButton
      ref={ref}
      variant={variant as NewButtonProps["variant"]}
      size={size}
      isLoading={isLoading}
      className={className}
      {...cleaned}
    >
      {children}
    </UIButton>
  );
});

// ---- Legacy Card mapping ---------------------------------------------------
export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
  [key: string]: any;
}

/**
 * @deprecated import from "./ui" instead.
 */
export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { hover = false, className, children, ...rest },
  ref
) {
  const cleaned: Record<string, any> = { ...rest };
  // Strip framer-motion props that may be passed from legacy call sites.
  delete cleaned.whileHover;
  delete cleaned.whileTap;
  delete cleaned.initial;
  delete cleaned.animate;
  delete cleaned.exit;
  delete cleaned.transition;

  return (
    <UICard
      ref={ref}
      padding="md"
      elevation={hover ? "raised" : "flat"}
      interactive={hover}
      className={className}
      {...(cleaned as NewCardProps)}
    >
      {children}
    </UICard>
  );
});
