import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function EstimatesLoading() {
  return (
    <div className={styles.screen}>
      <div className={styles.header}>
        <div className={styles.headerInfo}>
          <Bone w="160px" h="20px" r="8px" />
          <Bone w="240px" h="13px" r="5px" />
        </div>
        <div className={styles.headerActions}>
          <Bone w="80px" h="36px" r="10px" />
          <Bone w="80px" h="36px" r="10px" />
        </div>
      </div>
      <div className={styles.summaryCards}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={styles.summaryCard}>
            <Bone w="28px" h="28px" r="8px" />
            <Bone w={`${60 + i * 10}px`} h="11px" r="4px" />
            <Bone w={`${80 + i * 5}px`} h="20px" r="6px" />
          </div>
        ))}
      </div>
      <div className={styles.table}>
        <div className={styles.tableRow}>
          <Bone w="40%" h="13px" r="4px" />
          <Bone w="25%" h="13px" r="4px" />
          <Bone w="15%" h="13px" r="4px" />
        </div>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={styles.tableRow}>
            <Bone w={`${70 - i * 5}%`} h="13px" r="4px" />
            <Bone w={`${40 - i * 5}%`} h="13px" r="4px" />
            <Bone w="60px" h="13px" r="4px" />
          </div>
        ))}
      </div>
    </div>
  );
}
