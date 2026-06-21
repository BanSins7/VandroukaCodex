import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function BlogLoading() {
  return (
    <div className={styles.blog}>
      <div className={styles.pageHeader}>
        <Bone w="44px" h="44px" r="14px" />
        <div className={styles.headerText}>
          <Bone w="120px" h="24px" r="8px" />
          <Bone w="200px" h="13px" r="5px" />
        </div>
      </div>
      <div className={styles.searchRow}>
        <Bone w="100%" h="40px" r="10px" />
      </div>
      <div className={styles.grid}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className={styles.card}>
            <Bone w="100%" h="160px" r="14px" />
            <div className={styles.cardBody}>
              <Bone w="60px" h="11px" r="5px" />
              <Bone w={`${85 - i * 5}%`} h="14px" r="6px" />
              <Bone w="90%" h="11px" r="4px" />
              <Bone w="75%" h="11px" r="4px" />
              <div className={styles.cardMeta}>
                <Bone w="80px" h="11px" r="4px" />
                <Bone w="50px" h="11px" r="4px" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
