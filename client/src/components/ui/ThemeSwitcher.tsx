"use client";

import { type ReactElement } from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme, type ThemePreference } from "../../contexts/ThemeContext";
import { cn } from "../../lib/utils";
import styles from "./ThemeSwitcher.module.scss";

/**
 * Segmented 3-way theme switcher (light / system / dark).
 * Use in Settings and Landing topbar.
 */
export function ThemeSwitcher({ className }: { className?: string }) {
  const { preference, isHydrated, setPreference } = useTheme();

  const options: { id: ThemePreference; label: string; icon: ReactElement }[] = [
    { id: "light",  label: "Светлая",     icon: <Sun /> },
    { id: "system", label: "Системная",   icon: <Monitor /> },
    { id: "dark",   label: "Тёмная",      icon: <Moon /> },
  ];

  return (
    <div role="group" aria-label="Тема оформления" className={cn(styles.group, className)}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-label={opt.label}
          aria-pressed={isHydrated && preference === opt.id}
          className={cn(styles.option, isHydrated && preference === opt.id && styles.selected)}
          onClick={() => setPreference(opt.id)}
        >
          {opt.icon}
        </button>
      ))}
    </div>
  );
}

/**
 * Single-button toggle — tightest form factor for topbars.
 * Clicking cycles between explicit light/dark.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, isHydrated, toggleTheme } = useTheme();
  const label = !isHydrated
    ? "Theme"
    : theme === "dark" ? "Light theme" : "Dark theme";
  return (
    <button
      type="button"
      className={cn(styles.toggle, className)}
      onClick={toggleTheme}
      aria-label={label}
      data-theme={isHydrated ? theme : "light"}
      suppressHydrationWarning
    >
      <Sun className={styles.sun} />
      <Moon className={styles.moon} />
    </button>
  );
}
