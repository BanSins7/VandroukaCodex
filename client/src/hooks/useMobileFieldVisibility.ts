"use client";

import { useEffect, type RefObject } from "react";

/**
 * Prevent focused fields from disappearing behind iOS/Android virtual keyboards.
 * Only scroll when the active form control is actually outside the visible area.
 * Avoid interfering with map/gesture interactions elsewhere in the product.
 */
export function useMobileFieldVisibility(containerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const container = containerRef.current;
    if (!container) return;
    let frame = 0;
    let delayed = 0;
    const ensureVisible = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        if (!window.matchMedia("(max-width: 1024px)").matches) return;
        const active = document.activeElement;
        if (!(active instanceof HTMLElement) || !container.contains(active)) return;
        if (!active.matches("input, textarea, select, [contenteditable='true']")) return;
        const vv = window.visualViewport;
        const top = vv?.offsetTop ?? 0;
        const bottom = top + (vv?.height ?? window.innerHeight);
        const box = active.getBoundingClientRect();
        if (box.bottom > bottom - 20 || box.top < top + 8) {
          active.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
        }
      });
    };
    const onFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement) || !container.contains(event.target)) return;
      ensureVisible();
      window.clearTimeout(delayed);
      delayed = window.setTimeout(ensureVisible, 260);
    };
    container.addEventListener("focusin", onFocus);
    window.visualViewport?.addEventListener("resize", ensureVisible);
    window.visualViewport?.addEventListener("scroll", ensureVisible);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(delayed);
      container.removeEventListener("focusin", onFocus);
      window.visualViewport?.removeEventListener("resize", ensureVisible);
      window.visualViewport?.removeEventListener("scroll", ensureVisible);
    };
  }, [containerRef]);
}
