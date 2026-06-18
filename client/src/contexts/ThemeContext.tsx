"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
  ReactNode,
} from "react";

/**
 * ThemeContext — three-state theme with OS sync.
 *
 * preference: what the user selected ("light" | "dark" | "system")
 * resolved:   the actual theme currently rendered ("light" | "dark")
 *
 * `resolved` follows `preference`, or the OS media query when preference
 * is "system". A short class is applied to <html> during switches to
 * suppress transition flicker across complex trees.
 */

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type AccentPreference = "coral" | "teal" | "blue" | "plum" | "olive";

export const ACCENT_OPTIONS: Record<
  AccentPreference,
  {
    label: string;
    light: { brand: string; hover: string; soft: string; text: string; ring: string };
    dark: { brand: string; hover: string; soft: string; text: string; ring: string };
  }
> = {
  coral: {
    label: "Coral",
    light: { brand: "#F45B35", hover: "#D94A2B", soft: "#FFE3D8", text: "#8E2E1B", ring: "rgba(244, 91, 53, 0.22)" },
    dark: { brand: "#FF6A3D", hover: "#FF7A4D", soft: "rgba(255, 106, 61, 0.16)", text: "#FFD0BF", ring: "rgba(255, 106, 61, 0.30)" },
  },
  teal: {
    label: "Teal",
    light: { brand: "#2F8F83", hover: "#24746B", soft: "#DDF1ED", text: "#17524B", ring: "rgba(47, 143, 131, 0.22)" },
    dark: { brand: "#63C7BA", hover: "#86D8CF", soft: "rgba(99, 199, 186, 0.16)", text: "#C9F3ED", ring: "rgba(99, 199, 186, 0.30)" },
  },
  blue: {
    label: "Blue",
    light: { brand: "#4D7895", hover: "#3C637D", soft: "#E9F3FA", text: "#274B60", ring: "rgba(77, 120, 149, 0.22)" },
    dark: { brand: "#9BC3DA", hover: "#B7D7E8", soft: "rgba(155, 195, 218, 0.16)", text: "#D7ECF6", ring: "rgba(155, 195, 218, 0.30)" },
  },
  plum: {
    label: "Plum",
    light: { brand: "#8A5A78", hover: "#724863", soft: "#F2E5ED", text: "#5A324A", ring: "rgba(138, 90, 120, 0.22)" },
    dark: { brand: "#D6A3C2", hover: "#E4BDD2", soft: "rgba(214, 163, 194, 0.16)", text: "#F3D7E7", ring: "rgba(214, 163, 194, 0.30)" },
  },
  olive: {
    label: "Olive",
    light: { brand: "#6E873C", hover: "#596F30", soft: "#E8F0D8", text: "#40551F", ring: "rgba(110, 135, 60, 0.22)" },
    dark: { brand: "#B8D47A", hover: "#CCE794", soft: "rgba(184, 212, 122, 0.16)", text: "#E8F5C6", ring: "rgba(184, 212, 122, 0.30)" },
  },
};

interface ThemeContextValue {
  preference: ThemePreference;
  theme: ResolvedTheme;
  isHydrated: boolean;
  accent: AccentPreference;
  setPreference: (p: ThemePreference) => void;
  setAccent: (accent: AccentPreference) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = "vandrouka.theme";
const ACCENT_STORAGE_KEY = "vandrouka.accent";
const ACCENT_VERSION_KEY = "vandrouka.accent.v2";

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readStored(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* ignore */
  }
  return "system";
}

function readStoredAccent(): AccentPreference {
  if (typeof window === "undefined") return "blue";
  try {
    const v = localStorage.getItem(ACCENT_STORAGE_KEY);
    const migrated = localStorage.getItem(ACCENT_VERSION_KEY) === "1";
    if (!migrated && (!v || v === "coral")) {
      localStorage.setItem(ACCENT_STORAGE_KEY, "blue");
      localStorage.setItem(ACCENT_VERSION_KEY, "1");
      return "blue";
    }
    if (v === "coral" || v === "teal" || v === "blue" || v === "plum" || v === "olive") return v;
  } catch {
    /* ignore */
  }
  return "blue";
}

function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.add("theme-switching");

  root.dataset.theme = resolved;
  if (resolved === "dark") root.classList.add("dark");
  else root.classList.remove("dark");

  // Release the transition lock on the next frame.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
  });
}

function applyAccent(accent: AccentPreference, resolved: ResolvedTheme) {
  const root = document.documentElement;
  const palette = ACCENT_OPTIONS[accent][resolved];
  root.dataset.accent = accent;
  root.style.setProperty("--c-brand", palette.brand);
  root.style.setProperty("--c-brand-hover", palette.hover);
  root.style.setProperty("--c-brand-soft", palette.soft);
  root.style.setProperty("--c-brand-text", palette.text);
  root.style.setProperty("--c-brand-ring", palette.ring);
  root.style.setProperty("--c-chat-user-bg", palette.brand);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [accent, setAccentState] = useState<AccentPreference>("blue");
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>("light");
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setPreferenceState(readStored());
    setAccentState(readStoredAccent());
    setSystemTheme(getSystemTheme());
    setIsHydrated(true);
  }, []);

  // Watch OS preference while user is on "system".
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) =>
      setSystemTheme(e.matches ? "dark" : "light");

    if (mq.addEventListener) mq.addEventListener("change", handler);
    else mq.addListener(handler);

    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", handler);
      else mq.removeListener(handler);
    };
  }, []);

  const resolved: ResolvedTheme =
    preference === "system" ? systemTheme : preference;

  // Apply to <html> whenever resolved theme changes.
  useEffect(() => {
    if (!isHydrated) return;
    applyTheme(resolved);
    applyAccent(accent, resolved);
  }, [isHydrated, resolved, accent]);

  const setPreference = useCallback((p: ThemePreference) => {
    setPreferenceState(p);
    try {
      localStorage.setItem(STORAGE_KEY, p);
    } catch {
      /* ignore quota errors */
    }
  }, []);

  const setAccent = useCallback((nextAccent: AccentPreference) => {
    setAccentState(nextAccent);
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, nextAccent);
      localStorage.setItem(ACCENT_VERSION_KEY, "1");
    } catch {
      /* ignore quota errors */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    // Toggles between explicit light/dark (system is opted-out on toggle).
    setPreference(resolved === "dark" ? "light" : "dark");
  }, [resolved, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, theme: resolved, isHydrated, accent, setPreference, setAccent, toggleTheme }),
    [preference, resolved, isHydrated, accent, setPreference, setAccent, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}

/**
 * Inline script to avoid a flash of wrong theme on initial paint.
 * Rendered from index.html; included here as reference and for SSR hooks.
 */
export const themeBootstrapScript = `
(function () {
  try {
    var s = localStorage.getItem('${STORAGE_KEY}');
    var a = localStorage.getItem('${ACCENT_STORAGE_KEY}') || 'blue';
    var av = localStorage.getItem('${ACCENT_VERSION_KEY}');
    if (av !== '1' && (!a || a === 'coral')) { a = 'blue'; localStorage.setItem('${ACCENT_STORAGE_KEY}', 'blue'); localStorage.setItem('${ACCENT_VERSION_KEY}', '1'); }
    var sys = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var t = (s === 'light' || s === 'dark') ? s : sys;
    var r = document.documentElement;
    r.dataset.theme = t;
    r.dataset.accent = a;
    if (t === 'dark') r.classList.add('dark');
  } catch (e) {}
})();
`;
