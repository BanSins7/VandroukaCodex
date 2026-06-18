'use client';

import { motion, useInView, useReducedMotion, type Variants } from 'motion/react';
import { useRef, type CSSProperties, type ReactNode } from 'react';

const EASE_SPRING = [0.22, 1, 0.36, 1] as const;

// ── Variant definitions ────────────────────────────────────────────────────────

const variantMap = {
  fadeUp: {
    hidden: { opacity: 0, y: 28 },
    visible: { opacity: 1, y: 0 },
  },
  fadeScale: {
    hidden: { opacity: 0, y: 16, scale: 0.95 },
    visible: { opacity: 1, y: 0, scale: 1 },
  },
  fadeBlur: {
    hidden: { opacity: 0, y: 18, filter: 'blur(8px)' },
    visible: { opacity: 1, y: 0, filter: 'blur(0px)' },
  },
} satisfies Record<string, Variants>;

export type ScrollVariant = keyof typeof variantMap;

// ── ScrollReveal ───────────────────────────────────────────────────────────────

interface ScrollRevealProps {
  children: ReactNode;
  variant?: ScrollVariant;
  delay?: number;
  duration?: number;
  className?: string;
  style?: CSSProperties;
}

export function ScrollReveal({
  children,
  variant = 'fadeUp',
  delay = 0,
  duration = 0.58,
  className,
  style,
}: ScrollRevealProps) {
  const shouldReduceMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.15 });

  if (shouldReduceMotion) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      ref={ref}
      variants={variantMap[variant]}
      initial="hidden"
      animate={isInView ? 'visible' : 'hidden'}
      transition={{ duration, delay, ease: EASE_SPRING }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}

// ── ScrollStagger (grid/list container) ───────────────────────────────────────

interface ScrollStaggerProps {
  children: ReactNode;
  className?: string;
  stagger?: number;
  delayStart?: number;
}

export function ScrollStagger({
  children,
  className,
  stagger = 0.08,
  delayStart = 0,
}: ScrollStaggerProps) {
  const shouldReduceMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.08 });

  if (shouldReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: stagger, delayChildren: delayStart },
        },
      }}
      initial="hidden"
      animate={isInView ? 'visible' : 'hidden'}
      className={className}
    >
      {children}
    </motion.div>
  );
}

// ── Shared item variant (used in card children of ScrollStagger) ───────────────

export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 24, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.48, ease: [0.22, 1, 0.36, 1] },
  },
};
