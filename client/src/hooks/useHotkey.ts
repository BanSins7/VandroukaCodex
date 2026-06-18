import { useEffect } from "react";

interface HotkeyOptions {
  enabled?: boolean;
  preventDefault?: boolean;
  ignoreInInputs?: boolean;
}

/**
 * useHotkey — tiny keyboard binding helper.
 *
 * Usage:
 *   useHotkey("mod+k", () => setSearchOpen(true));
 *
 * `mod` maps to Command on macOS and Control on others.
 */
export function useHotkey(
  keys: string,
  handler: (e: KeyboardEvent) => void,
  { enabled = true, preventDefault = true, ignoreInInputs = true }: HotkeyOptions = {}
) {
  useEffect(() => {
    if (!enabled) return;

    const isMac =
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad/.test(navigator.platform);

    const parts = keys.toLowerCase().split("+").map((s) => s.trim());
    const required = {
      mod: parts.includes("mod"),
      ctrl: parts.includes("ctrl"),
      meta: parts.includes("meta"),
      alt: parts.includes("alt"),
      shift: parts.includes("shift"),
      key: parts.filter(
        (p) => !["mod", "ctrl", "meta", "alt", "shift"].includes(p)
      )[0],
    };

    const onKey = (e: KeyboardEvent) => {
      if (ignoreInInputs) {
        const t = e.target as HTMLElement | null;
        if (
          t &&
          (t.tagName === "INPUT" ||
            t.tagName === "TEXTAREA" ||
            t.isContentEditable)
        ) {
          // allow mod+k-style bindings even in inputs
          if (!required.mod && !required.ctrl && !required.meta) return;
        }
      }

      const modMatch = required.mod
        ? isMac
          ? e.metaKey
          : e.ctrlKey
        : true;

      if (!modMatch) return;
      if (required.ctrl && !e.ctrlKey) return;
      if (required.meta && !e.metaKey) return;
      if (required.alt !== e.altKey && (required.alt || e.altKey)) return;
      if (required.shift !== e.shiftKey && (required.shift || e.shiftKey)) return;
      if (required.key && e.key.toLowerCase() !== required.key) return;

      if (preventDefault) e.preventDefault();
      handler(e);
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys, handler, enabled, preventDefault, ignoreInInputs]);
}
