import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function BookingLoading() {
  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <Bone w="180px" h="24px" r="8px" />
          <Bone w="260px" h="13px" r="5px" />
        </div>
      </div>
      <div className={styles.tabs}>
        {[1, 2, 3].map((i) => (
          <Bone key={i} w={`${100 + i * 10}px`} h="40px" r="12px" />
        ))}
      </div>
      <div className={styles.cards}>
        {[1, 2, 3].map((i) => (
          <div key={i} className={styles.card}>
            <div className={styles.cardHeader}>
              <Bone w="36px" h="36px" r="10px" />
              <div className={styles.cardHeaderText}>
                <Bone w={`${120 + i * 10}px`} h="15px" r="6px" />
                <Bone w={`${180 - i * 10}px`} h="12px" r="5px" />
              </div>
            </div>
            <Bone w="100%" h="48px" r="12px" />
          </div>
        ))}
      </div>
    </div>
  );
}
