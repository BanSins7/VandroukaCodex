"use client";

import { useEffect, useState } from "react";

const INPUT_TAGS = ["INPUT", "TEXTAREA", "SELECT"];

/**
 * Tracks virtual keyboard visibility and height for mobile layouts.
 * Sets `--keyboard-h` on documentElement (used by tabbars and FAB positioning).
 */
export function useMobileKeyboardInset(enabled = true) {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let focusOutTimer: ReturnType<typeof setTimeout> | null = null;

    const onFocusIn = (e: FocusEvent) => {
      if (INPUT_TAGS.includes((e.target as HTMLElement)?.tagName)) {
        setKeyboardOpen(true);
      }
    };

    const onFocusOut = () => {
      if (focusOutTimer) clearTimeout(focusOutTimer);
      focusOutTimer = setTimeout(() => {
        const active = document.activeElement;
        if (!active || !INPUT_TAGS.includes(active.tagName)) {
          setKeyboardOpen(false);
        }
      }, 100);
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    return () => {
      if (focusOutTimer) clearTimeout(focusOutTimer);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      const kh = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty("--keyboard-h", `${kh}px`);
    };

    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();

    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--keyboard-h");
    };
  }, [enabled]);

  return { keyboardOpen };
}
