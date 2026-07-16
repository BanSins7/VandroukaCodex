"use client";

import type { ReactNode } from "react";

export function LandingFrame({ children }: { children: ReactNode }) {
  return <div className="relative min-h-screen bg-white">{children}</div>;
}
