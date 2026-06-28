import { Skeleton } from "@/components/ui/Skeleton";
import styles from "./loading.module.scss";

export default function PersonalSessionLoading() {
  return (
    <main className={styles.page}>
      <div className={styles.chrome}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarTop}>
            <Skeleton variant="text" width={120} height={22} />
            <Skeleton variant="block" width="100%" height={50} />
            <Skeleton variant="block" width="100%" height={44} />
            <div className={styles.nav}>
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} variant="block" width="100%" height={48} />
              ))}
            </div>
          </div>
          <div className={styles.sidebarBottom}>
            <Skeleton variant="block" width="100%" height={96} />
            <Skeleton variant="block" width="100%" height={56} />
          </div>
        </aside>

        <section className={styles.content}>
          <div className={styles.contentHeader}>
            <Skeleton variant="text" width={180} height={28} />
            <Skeleton variant="line" width="min(320px, 60%)" />
          </div>
          <div className={styles.tripGrid}>
            {Array.from({ length: 4 }, (_, i) => (
              <article key={i} className={styles.tripCard}>
                <Skeleton variant="block" className={styles.tripImage} />
                <div className={styles.tripBody}>
                  <Skeleton variant="text" width="72%" />
                  <Skeleton variant="line" width="55%" />
                  <div className={styles.tripMeta}>
                    <Skeleton variant="circle" width={28} height={28} />
                    <Skeleton variant="circle" width={28} height={28} />
                    <Skeleton variant="line" width={64} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
