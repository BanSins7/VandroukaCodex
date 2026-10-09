"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useNav } from "@payloadcms/ui";

/**
 * Payload keeps its Nav drawer state in client context. Keep the native Nav
 * open on desktop, while preserving the normal hamburger/drawer behavior on
 * narrow screens.
 */
export default function AdminNavController({ children }: { children: ReactNode }) {
  const { setNavOpen } = useNav();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const resource = searchParams.get("resource");

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");

    const sync = () => setNavOpen(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [setNavOpen, pathname, resource]);

  return <>{children}</>;
}
