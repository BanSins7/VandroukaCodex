import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function DashboardLoading() {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <Bone w="180px" h="24px" r="8px" />
        <Bone w="260px" h="14px" r="6px" />
      </div>
      <div className={styles.contentArea}>
        {[1, 2, 3].map((i) => (
          <div key={i} className={styles.row}>
            <Bone w="40px" h="40px" r="50%" />
            <div className={styles.rowBody}>
              <Bone w={`${75 - i * 10}%`} h="14px" r="6px" />
              <Bone w={`${50 - i * 5}%`} h="12px" r="5px" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
