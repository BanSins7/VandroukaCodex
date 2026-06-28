"use client";

import { ThemeToggle } from "@/components/ui";
import styles from "./AuthPageShell.module.scss";

export function AuthPageShell({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>Vandrouka</span>
        <ThemeToggle />
      </header>
      <div className={styles.body}>
        <div className={styles.card}>{children}</div>
      </div>
    </main>
  );
}

export { styles as authPageStyles };
