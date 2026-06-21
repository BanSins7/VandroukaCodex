import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function PlannerLoading() {
  return (
    <div className={styles.screen}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarSection}>
          <Bone w="80px" h="11px" r="4px" />
          <Bone w="100%" h="36px" r="10px" />
        </div>
        <div className={styles.sidebarSection}>
          <Bone w="60px" h="11px" r="4px" />
          <div className={styles.chips}>
            {[1, 2, 3, 4].map((i) => (
              <Bone key={i} w={`${50 + i * 8}px`} h="30px" r="8px" />
            ))}
          </div>
        </div>
        <div className={styles.sidebarSection}>
          <Bone w="70px" h="11px" r="4px" />
          <Bone w="100%" h="6px" r="3px" />
        </div>
      </aside>

      <div className={styles.main}>
        <div className={styles.grid}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={styles.card}>
              <Bone w="100%" h="100px" r="12px" />
              <div className={styles.cardBody}>
                <Bone w="60%" h="13px" r="5px" />
                <Bone w="80%" h="11px" r="4px" />
                <div className={styles.cardFooter}>
                  <Bone w="50px" h="11px" r="4px" />
                  <Bone w="32px" h="32px" r="50%" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
