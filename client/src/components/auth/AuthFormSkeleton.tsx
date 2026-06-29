"use client";

import { Skeleton } from "@/components/ui";
import { AuthExperienceShell } from "./AuthPageShell";
import styles from "./AuthPageShell.module.scss";

export function AuthFormSkeleton() {
  return (
    <AuthExperienceShell>
      <div className={styles.formCard}>
        <Skeleton variant="line" width="60%" height={28} />
        <Skeleton variant="line" width="85%" height={16} style={{ marginTop: 12 }} />
        <div style={{ display: "grid", gap: 16, marginTop: 28 }}>
          <Skeleton variant="block" height={44} />
          <Skeleton variant="block" height={44} />
          <Skeleton variant="block" height={44} />
        </div>
      </div>
    </AuthExperienceShell>
  );
}
