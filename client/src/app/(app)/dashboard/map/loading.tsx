import { Bone } from "@/components/SkeletonBone";
import styles from "./loading.module.scss";

export default function MapLoading() {
  return (
    <div className={styles.screen}>
      <div className={styles.mapPlaceholder} />
      <div className={styles.overlay}>
        <Bone w="36px" h="36px" r="10px" />
        <div className={styles.overlayBody}>
          <Bone w="200px" h="16px" r="6px" />
          <Bone w="140px" h="12px" r="5px" />
        </div>
      </div>
    </div>
  );
}
