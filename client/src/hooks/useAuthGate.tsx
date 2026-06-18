"use client";

import { useCallback, useState } from "react";
import { useAuthStore } from "@/store/authStore";
import { AuthRequiredModal } from "@/components/AuthRequiredModal";

/**
 * Point-of-use authentication gate for protected actions.
 *
 * A "real" account (registered/logged-in, not a guest) is required. For guests
 * or anonymous visitors, `ensureAuth` opens a modal instead of running the
 * action and returns false.
 *
 * Usage:
 *   const { ensureAuth, gate } = useAuthGate();
 *   <button onClick={() => ensureAuth(() => doProtectedThing())}>…</button>
 *   {gate}
 */
export function useAuthGate(description?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isGuest = useAuthStore((s) => s.isGuest);
  const [open, setOpen] = useState(false);

  const isRealUser = isAuthenticated && !isGuest;

  const ensureAuth = useCallback(
    (action?: () => void): boolean => {
      if (isRealUser) {
        action?.();
        return true;
      }
      setOpen(true);
      return false;
    },
    [isRealUser]
  );

  const gate = (
    <AuthRequiredModal open={open} onClose={() => setOpen(false)} description={description} />
  );

  return { ensureAuth, isRealUser, gate };
}
