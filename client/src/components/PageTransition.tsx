"use client";

import { motion } from "motion/react";
import { ReactNode } from "react";

interface PageTransitionProps {
  children: ReactNode;
  fullscreen?: boolean;
}

export function PageTransition({ children, fullscreen }: PageTransitionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: fullscreen ? 0 : 18, scale: fullscreen ? 1 : 0.988 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      style={
        fullscreen
          ? {
              width: "100%",
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }
          : undefined
      }
      data-fullscreen={fullscreen ? "" : undefined}
    >
      {children}
    </motion.div>
  );
}
