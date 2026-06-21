import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function SavedLoading() {
  return (
    <div className={styles.screen}>
      <div className={styles.header}>
        <Bone w="44px" h="44px" r="14px" />
        <div className={styles.headerText}>
          <Bone w="160px" h="24px" r="8px" />
          <Bone w="220px" h="13px" r="5px" />
        </div>
      </div>
      <div className={styles.grid}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={styles.card}>
            <Bone w="100%" h="140px" r="14px" />
            <div className={styles.cardBody}>
              <Bone w="80px" h="11px" r="5px" />
              <Bone w={`${85 - i * 5}%`} h="14px" r="6px" />
              <Bone w="60%" h="11px" r="5px" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
