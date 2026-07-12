"use client";

import { Skeleton } from "@/components/ui";
import styles from "./AuthPageShell.module.scss";

/** Lightweight loading shell — no ThemeToggle / Alesya (avoids provider edge cases). */
export function AuthFormSkeleton() {
  return (
    <main className={`${styles.page} ${styles.skeletonOnly}`} aria-busy="true">
      <div className={styles.formPanel}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <span className={styles.headerSpacer} />
          </div>
        </header>
        <div className={styles.content}>
          <div className={styles.formCard}>
            <p className={styles.skeletonLabel}>Vandrouka</p>
            <Skeleton variant="line" width="60%" height={28} />
            <Skeleton variant="line" width="85%" height={16} style={{ marginTop: 12 }} />
            <div style={{ display: "grid", gap: 16, marginTop: 28 }}>
              <Skeleton variant="block" height={44} />
              <Skeleton variant="block" height={44} />
              <Skeleton variant="block" height={44} />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
