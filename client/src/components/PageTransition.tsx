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
      initial={{ opacity: 0, y: fullscreen ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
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
