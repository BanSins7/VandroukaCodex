"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Remount section pages on tab change so chat does not stick when switching tabs. */
export default function TripWorkspaceTemplate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return <div key={pathname}>{children}</div>;
}
